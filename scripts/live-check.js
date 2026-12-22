#!/usr/bin/env node
'use strict';

// Calls every published capability once against its live site, the way a user
// would: the locked klura CLI installs each package from the public registry
// and calls it with the input its own call fixture records.
//
// Fixtures prove a package against a recorded response. This proves the site
// still answers that way. A capability passes when the call ends in a success
// outcome; a failed call is tried once more after a pause, so a slow minute at
// a site is not reported as a broken tool.

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SOURCE_ROOT = path.join(__dirname, '..', 'tools');
const ISSUE_TITLE_PREFIX = 'Live check failing: ';
const PARALLEL_PACKAGES = 4;
const PAUSE_BETWEEN_CALLS_MS = 1200;
const PAUSE_BEFORE_RETRY_MS = 20_000;
const CALL_TIMEOUT_MS = 90_000;

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function cliPath() {
  const manifestPath = path.join(__dirname, '..', 'node_modules', '@klura', 'runtime', 'package.json');
  const { bin } = readJson(manifestPath);
  return path.join(path.dirname(manifestPath), typeof bin === 'string' ? bin : bin.klura);
}

/** One call per public capability of the stable release, from its own fixture. */
function plannedCalls(sourceRoot = SOURCE_ROOT) {
  return fs
    .readdirSync(sourceRoot)
    .filter((name) => fs.existsSync(path.join(sourceRoot, name, 'registry.json')))
    .sort()
    .map((packageId) => {
      const directory = path.join(sourceRoot, packageId);
      const manifest = readJson(path.join(directory, 'registry.json'));
      const stable = manifest.releases.find((release) => release.source === 'package.source.json');
      if (!stable || stable.state !== 'installable') return { packageId, calls: [] };
      const capabilities = readJson(path.join(directory, stable.source)).package.capabilities;
      const fixtures = fs
        .readdirSync(path.join(directory, 'fixtures'))
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => readJson(path.join(directory, 'fixtures', name)))
        .filter(
          (fixture) =>
            fixture.kind === 'call' &&
            fixture.version === manifest.stable_version &&
            fixture.expected?.result?.outcome_class === 'success',
        );
      const calls = Object.entries(capabilities)
        .filter(([, capability]) => capability.visibility === 'public')
        .map(([capability]) => ({
          capability,
          input: fixtures.find((fixture) => fixture.capability === capability)?.input,
        }));
      return { packageId, calls };
    });
}

function runCli(args, home, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath(), ...args, '--json'], {
      env: { ...process.env, KLURA_HOME: home },
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('close', () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(output));
      } catch {
        // The output can hold what the site returned, and this text ends up in a
        // public log and issue, so say only how much there was.
        resolve({ kind: 'cli_failure', reason: unreadableOutput(output) });
      }
    });
  });
}

/** Describes output that was not a JSON answer without repeating any of it. */
function unreadableOutput(output) {
  const bytes = Buffer.byteLength(output);
  return bytes === 0 ? 'no output' : `no JSON answer in ${bytes} bytes of output`;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** `null` when the answer is a success outcome, else why it is not. */
function failureOf(answer) {
  const result = answer.result ?? answer;
  if (result.kind === 'outcome' && result.outcome_class === 'success') return null;
  const code = result.code ?? result.kind ?? 'unknown';
  const reason = String(result.reason ?? '').slice(0, 240);
  return reason ? `${code}: ${reason}` : String(code);
}

async function checkPackage({ packageId, calls, installFailure }, home, pauses) {
  if (installFailure) {
    return calls.map(({ capability }) => ({
      packageId,
      capability,
      failure: installFailure,
      attempts: 1,
    }));
  }
  const rows = [];
  for (const { capability, input } of calls) {
    if (input === undefined) {
      rows.push({ packageId, capability, failure: 'no success call fixture', attempts: 0 });
      continue;
    }
    const args = ['call', `${packageId}.${capability}`, '--input', JSON.stringify(input)];
    let failure = failureOf(await runCli(args, home, CALL_TIMEOUT_MS));
    let attempts = 1;
    if (failure !== null) {
      await pause(pauses.retry);
      failure = failureOf(await runCli(args, home, CALL_TIMEOUT_MS));
      attempts = 2;
    }
    rows.push({ packageId, capability, failure, attempts });
    await pause(pauses.between);
  }
  return rows;
}

async function liveCheck(packages, home, pauses) {
  // Installs share one home and are not safe side by side; calls are.
  const queue = [];
  for (const entry of packages) {
    const installed = await runCli(['install', entry.packageId], home, CALL_TIMEOUT_MS);
    const installFailure =
      installed.action === 'installed'
        ? null
        : `install: ${installed.code ?? installed.reason ?? 'failed'}`;
    queue.push({ ...entry, installFailure });
  }
  const rows = [];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      rows.push(...(await checkPackage(next, home, pauses)));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_PACKAGES }, worker));
  return rows.sort((a, b) =>
    `${a.packageId}.${a.capability}`.localeCompare(`${b.packageId}.${b.capability}`),
  );
}

/** Failing capabilities by package; a package with none is absent. */
function failuresByPackage(rows) {
  const failing = new Map();
  for (const row of rows) {
    if (row.failure === null) continue;
    failing.set(row.packageId, [...(failing.get(row.packageId) ?? []), row]);
  }
  return failing;
}

function summary(rows) {
  const failing = failuresByPackage(rows);
  const packages = new Set(rows.map((row) => row.packageId));
  const passed = rows.filter((row) => row.failure === null);
  const lines = [
    '## Live check',
    '',
    `${passed.length} of ${rows.length} capabilities answered; ` +
      `${packages.size - failing.size} of ${packages.size} packages are fully working.`,
  ];
  const retried = passed.filter((row) => row.attempts > 1);
  if (retried.length > 0) {
    lines.push('', `Passed on the second attempt: ${retried.map((row) => `\`${row.packageId}.${row.capability}\``).join(', ')}.`);
  }
  if (failing.size > 0) {
    lines.push('', '| Capability | Failure |', '| --- | --- |');
    for (const failures of failing.values()) {
      for (const row of failures) {
        lines.push(`| \`${row.packageId}.${row.capability}\` | ${row.failure.replace(/\|/g, '\\|')} |`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

function gh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`gh ${args[0]} ${args[1]} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

/**
 * One issue per failing package: opened on the first failing run, commented on
 * while it keeps failing, closed by the first run in which the package works.
 */
function reportIssues(rows, run = gh) {
  const open = JSON.parse(
    run(['issue', 'list', '--state', 'open', '--limit', '200', '--json', 'number,title']),
  ).filter((issue) => issue.title.startsWith(ISSUE_TITLE_PREFIX));
  const failing = failuresByPackage(rows);
  const checked = new Set(rows.map((row) => row.packageId));
  const actions = [];
  for (const [packageId, failures] of failing) {
    const body = failures.map((row) => `- \`${packageId}.${row.capability}\`: ${row.failure}`).join('\n');
    const existing = open.find((issue) => issue.title === ISSUE_TITLE_PREFIX + packageId);
    if (existing) {
      run(['issue', 'comment', String(existing.number), '--body', `Still failing:\n\n${body}`]);
      actions.push(`commented #${existing.number} ${packageId}`);
    } else {
      const text = `The daily live check could not get a success from the live site, twice in one run:\n\n${body}`;
      run(['issue', 'create', '--title', ISSUE_TITLE_PREFIX + packageId, '--body', text]);
      actions.push(`opened ${packageId}`);
    }
  }
  for (const issue of open) {
    const packageId = issue.title.slice(ISSUE_TITLE_PREFIX.length);
    if (!checked.has(packageId) || failing.has(packageId)) continue;
    run(['issue', 'close', String(issue.number), '--comment', 'Every capability answered in the latest live check.']);
    actions.push(`closed #${issue.number} ${packageId}`);
  }
  return actions;
}

// The CLI leaves a background daemon running and has no command to stop it.
// Only daemons started from this checkout's own runtime are matched.
function stopDaemons() {
  if (process.platform === 'win32') return;
  const daemon = path.join(path.dirname(cliPath()), 'klura-daemon.js');
  spawnSync('pkill', ['-f', daemon]);
}

async function main(argv) {
  const only = argv.find((argument) => !argument.startsWith('--'))?.split(',');
  const packages = plannedCalls().filter(({ packageId }) => !only || only.includes(packageId));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'klura-live-check-'));
  let rows;
  try {
    rows = await liveCheck(packages, home, {
      between: PAUSE_BETWEEN_CALLS_MS,
      retry: PAUSE_BEFORE_RETRY_MS,
    });
  } finally {
    stopDaemons();
    fs.rmSync(home, { recursive: true, force: true });
  }
  const text = summary(rows);
  process.stdout.write(text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  if (argv.includes('--report-issues')) {
    for (const action of reportIssues(rows)) process.stdout.write(`${action}\n`);
  }
  // A broken tool is reported as an issue, not as a failed run: the run fails
  // only when the check itself could not do its job.
  if (rows.length === 0) throw new Error('the live check found no capability to call');
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.stack ?? error}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  unreadableOutput,
  plannedCalls,
  failureOf,
  failuresByPackage,
  summary,
  reportIssues,
};
