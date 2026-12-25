#!/usr/bin/env node
'use strict';

// Calls the packages in this working tree, published or not, against their
// live sites with the inputs in live-cases.json. A package whose answers all
// hold up gets a record in that file, which the pull-request check asks for.
//
//   npm run check:new-inputs -- thomann elgiganten
//
// Run it from an ordinary connection: some sites refuse GitHub's runners. The
// packages are built into a throwaway registry signed with a key made for this
// run, and only the processes started here trust that key. Answers are judged
// and dropped: no answer is printed or saved.

const { execFileSync, spawnSync } = require('node:child_process');
const { generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REGISTRY_ORIGIN = 'https://registry.klura.ai';
const PARALLEL_PACKAGES = 6;
const CALL_TIMEOUT_MS = 60_000;
const PAUSE_BETWEEN_CALLS_MS = 1000;
const PAUSE_BEFORE_RETRY_MS = 8000;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// Preloaded into the klura processes of this run: registry requests are
// answered from the built directory, and its key replaces the built-in one.
function useLocalRegistry(directory) {
  const networkFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? input.href));
    if (url.origin !== REGISTRY_ORIGIN) return networkFetch(input, init);
    const file = path.join(directory, 'public', path.normalize(url.pathname));
    return fs.existsSync(file)
      ? new Response(fs.readFileSync(file), { status: 200 })
      : new Response(null, { status: 404 });
  };
  const publicKey = fs.readFileSync(path.join(directory, 'key.pem'), 'utf8').trim();
  const compile = Module.prototype._compile;
  Module.prototype._compile = function (content, file, ...rest) {
    const isAuthority = file.endsWith(path.join('registry', 'default-service.js'));
    const pem = /-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/;
    if (isAuthority && !pem.test(content)) throw new Error('the runtime no longer holds its registry key here');
    return compile.call(this, isAuthority ? content.replace(pem, publicKey) : content, file, ...rest);
  };
}

function buildLocalRegistry(directory, packages) {
  for (const { packageId, directory: source } of packages) {
    fs.cpSync(source, path.join(directory, 'tools', packageId), { recursive: true });
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  fs.writeFileSync(path.join(directory, 'key.pem'), publicKey.export({ type: 'spki', format: 'pem' }));
  execFileSync(
    process.execPath,
    [
      path.join(__dirname, 'build-static-registry.js'),
      ...['--registry-origin', REGISTRY_ORIGIN, '--source-root', path.join(directory, 'tools')],
      ...['--output', path.join(directory, 'public')],
    ],
    {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, KLURA_REGISTRY_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }) },
    },
  );
}

/** Every object in an answer, in reading order. */
function objectsIn(value, found = []) {
  if (Array.isArray(value)) value.forEach((item) => objectsIn(item, found));
  else if (value && typeof value === 'object') {
    found.push(value);
    Object.values(value).forEach((item) => objectsIn(item, found));
  }
  return found;
}

function takenValue(object, rule, type) {
  const { field, match } = typeof rule === 'string' ? { field: rule } : rule;
  let value = object[field];
  if (value === null || value === undefined || value === '' || typeof value === 'object') return undefined;
  if (match) value = new RegExp(match, 'u').exec(String(value))?.[1];
  if (value === undefined) return undefined;
  return type === 'integer' || type === 'number' ? Number(value) : String(value);
}

/** Cases made from what a listing holds right now, for ids that do not last. */
function casesFromListing(from, data, properties) {
  const cases = new Map();
  for (const object of objectsIn(data)) {
    const input = {};
    for (const [name, rule] of Object.entries(from.take)) input[name] = takenValue(object, rule, properties[name]?.type);
    if (Object.values(input).includes(undefined)) continue;
    const words = from.expect && typeof object[from.expect] === 'string' ? object[from.expect].match(/[\p{L}\p{N}]{4,}/gu) : null;
    if (from.expect && !words) continue;
    const key = JSON.stringify(input);
    if (!cases.has(key)) cases.set(key, { input, ...(words ? { expect: words[0] } : {}) });
    if (cases.size === (from.count ?? 2)) break;
  }
  return [...cases.values()];
}

async function callOnce(runCli, name, input, home) {
  const answer = await runCli(['call', name, '--input', JSON.stringify(input)], home, CALL_TIMEOUT_MS);
  return answer.result ?? answer;
}

async function callTwice(runCli, name, input, home) {
  const result = await callOnce(runCli, name, input, home);
  if (result.kind === 'outcome') return result;
  await pause(PAUSE_BEFORE_RETRY_MS);
  return callOnce(runCli, name, input, home);
}

/** Problems by capability for one installed package. */
async function checkPackage({ packageId, directory }, fixtureInputs, home, runCli) {
  const { CASES_FILE, answerProblems } = require('./live-cases');
  const source = readJson(path.join(directory, 'package.source.json')).package;
  const { capabilities } = readJson(path.join(directory, CASES_FILE));
  const problems = [];
  const inputFor = (capability, changes) => ({ ...fixtureInputs[capability], ...changes });
  for (const [capability, entry] of Object.entries(capabilities)) {
    const name = `${packageId}.${capability}`;
    const { properties = {} } = source.capabilities[capability].input_schema ?? {};
    const answers = [];
    for (const one of entry.cases) {
      let cases = [one];
      if (one.from) {
        const listing = await callTwice(
          runCli,
          `${packageId}.${one.from.capability}`,
          inputFor(one.from.capability, one.from.input),
          home,
        );
        cases = casesFromListing(one.from, listing.data, properties).map((made) => ({
          ...made,
          input: { ...one.input, ...made.input },
          expect: made.expect ?? one.expect,
        }));
        if (cases.length < (one.from.count ?? 2)) {
          problems.push(`${name}: ${one.from.capability} gave ${cases.length} inputs to try`);
        }
      }
      for (const made of cases) {
        const input = inputFor(capability, made.input);
        answers.push({ input, one: made, result: await callTwice(runCli, name, input, home) });
        await pause(PAUSE_BETWEEN_CALLS_MS);
      }
    }
    problems.push(...answerProblems(entry, answers).map((problem) => `${name} ${problem}`));
  }
  return problems;
}

function writeRecord(directory) {
  const { CASES_FILE, fingerprint } = require('./live-cases');
  const file = path.join(directory, CASES_FILE);
  const { version } = readJson(path.join(directory, 'package.source.json')).package;
  const checked = { version, date: new Date().toISOString().slice(0, 10), ...fingerprint(directory) };
  fs.writeFileSync(file, `${JSON.stringify({ capabilities: readJson(file).capabilities, checked }, null, 2)}\n`);
}

async function main(names) {
  const { casesProblems, CASES_FILE, packageDirectories, untriedInputs } = require('./live-cases');
  const { cliPath, plannedCalls, runCli } = require('./live-check');
  const all = packageDirectories(path.join(ROOT, 'tools'));
  const packages = names.includes('--all') ? all : all.filter(({ packageId }) => names.includes(packageId));
  const unknown = names.filter((name) => name !== '--all' && !all.some(({ packageId }) => packageId === name));
  if (packages.length === 0 || unknown.length > 0) {
    throw new Error(`usage: npm run check:new-inputs -- <package>...${unknown.length ? ` (unknown: ${unknown.join(', ')})` : ''}`);
  }
  const unready = packages.flatMap(({ packageId, directory }) =>
    casesProblems(readJson(path.join(directory, 'package.source.json')), readJson(path.join(directory, CASES_FILE))).map(
      (problem) => `${packageId}: ${problem}`,
    ),
  );
  if (unready.length > 0) throw new Error(unready.join('\n'));

  const planned = new Map(
    plannedCalls().map(({ packageId, calls }) => [
      packageId,
      Object.fromEntries(calls.map(({ capability, input }) => [capability, input])),
    ]),
  );
  for (const { packageId, directory } of names.includes('--all') ? [] : packages) {
    const source = readJson(path.join(directory, 'package.source.json')).package;
    for (const [capability, entry] of Object.entries(readJson(path.join(directory, CASES_FILE)).capabilities)) {
      const untried = untriedInputs(source.capabilities[capability], entry, planned.get(packageId)?.[capability]);
      if (untried.length > 0) console.log(`note ${packageId}.${capability}: no case changes ${untried.join(', ')}`);
    }
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'klura-new-inputs-'));
  const home = path.join(directory, 'home');
  let passed = 0;
  try {
    buildLocalRegistry(directory, packages);
    process.env.KLURA_LOCAL_REGISTRY = directory;
    process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --require ${JSON.stringify(__filename)}`.trim();
    // Installs share one home and are not safe side by side; calls are.
    for (const { packageId } of packages) {
      const installed = await runCli(['install', packageId], home, CALL_TIMEOUT_MS);
      if (installed.action !== 'installed') throw new Error(`cannot install ${packageId}: ${installed.code ?? installed.reason}`);
    }
    const queue = [...packages];
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const problems = await checkPackage(next, planned.get(next.packageId), home, runCli);
        if (problems.length === 0) {
          writeRecord(next.directory);
          passed += 1;
        }
        console.log(problems.length === 0 ? `ok   ${next.packageId}` : problems.map((one) => `FAIL ${one}`).join('\n'));
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_PACKAGES }, worker));
  } finally {
    spawnSync(process.execPath, [cliPath(), 'daemon', 'stop'], { env: { ...process.env, KLURA_HOME: home }, stdio: 'ignore' });
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
  }
  console.log(`\n${passed} of ${packages.length} packages hold up with new inputs.`);
  if (passed < packages.length) process.exitCode = 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
} else if (process.env.KLURA_LOCAL_REGISTRY && module.parent?.id === 'internal/preload') {
  useLocalRegistry(process.env.KLURA_LOCAL_REGISTRY);
}

module.exports = { casesFromListing };
