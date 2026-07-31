#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FIXTURE_RUN_ID = 'run_v1_00000000000000000000000000000000';
const FIXTURE_OPERATION_ID = 'op_v1_00000000000000000000000000000000';

function parseFixture(value, field, runtime) {
  return runtime.parsePublicPackageFixture(value, field);
}

function fixtureFiles(packageDirectory, runtime) {
  const directory = path.join(packageDirectory, 'fixtures');
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new Error(`${path.basename(packageDirectory)} must contain fixtures/`);
    }
    throw error;
  }
  if (entries.length === 0) throw new Error(`${path.basename(packageDirectory)}/fixtures must not be empty`);
  return entries
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((entry) => {
      if (!entry.isFile() || entry.isSymbolicLink() || !entry.name.endsWith('.json')) {
        throw new Error(`${path.basename(packageDirectory)}/fixtures may contain only regular .json files`);
      }
      const parsedName = runtime.parsePackageFixtureFileName(
        entry.name,
        `${path.basename(packageDirectory)}/fixtures/${entry.name}`,
      );
      return { file: path.join(directory, entry.name), fileKind: parsedName.kind };
    });
}

function readFixture(file, runtime) {
  const stats = fs.lstatSync(file);
  if (!stats.isFile() || stats.isSymbolicLink()) throw new Error(`${file} must be a regular file`);
  return runtime.parsePublicPackageFixtureBytes(
    fs.readFileSync(file),
    `fixture ${path.basename(file)}`,
  );
}

function executeFixture(fixture, entry, runtime) {
  const capability = entry.package.package.capabilities[fixture.capability];
  if (capability === undefined) {
    throw new Error(`fixture capability ${fixture.capability} is absent from ${entry.package.package.package_id}@${fixture.version}`);
  }
  runtime.validateJsonSchema(fixture.input, capability.input_schema, 'fixture.input');
  const responseQueue = createResponseQueue(fixture, runtime);
  if (fixture.kind === 'call') {
    return responseQueue.caller
      .call(capability, fixture.input)
      .then((result) => {
        responseQueue.assertExhausted();
        assertCanonicalEqual(result, fixture.expected.result, 'call fixture result', runtime);
      });
  }
  if (capability.collection === null) {
    throw new Error(`run fixture ${fixture.capability} requires a collection capability`);
  }
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'klura-tool-fixture-'));
  try {
    const store = new runtime.RunStoreV1(home);
    const service = new runtime.ScrapeRunServiceV1(
      store,
      responseQueue.caller,
      () => new Date('2026-01-01T00:00:00Z'),
    );
    return service
      .start({
        run_id: FIXTURE_RUN_ID,
        operation_id: FIXTURE_OPERATION_ID,
        artifact: {
          package_id: entry.package.package.package_id,
          version: entry.package.package.version,
          package_digest: runtime.sha256Digest(entry.package.bytes),
          capability: fixture.capability,
          runtime_range: entry.registry_version.runtime_range,
        },
        owner: capability,
        capabilities: entry.package.package.capabilities,
        input: fixture.input,
        caller_bounds: fixture.caller_bounds,
        output: {
          kind: 'file',
          requested_path: path.join(home, 'fixture-output.ndjson'),
          format: 'ndjson',
        },
        ...(fixture.input_mode_id === null ? {} : { input_mode_id: fixture.input_mode_id }),
      })
      .then((result) => {
        responseQueue.assertExhausted();
        const projected = { ...result };
        delete projected.run_id;
        assertCanonicalEqual(projected, fixture.expected.result, 'run fixture result', runtime);
        assertCanonicalEqual(
          runtime.readCommittedRunItems(store, result.run_id),
          fixture.expected.items,
          'run fixture items',
          runtime,
        );
      })
      .finally(() => fs.rmSync(home, { recursive: true, force: true }));
  } catch (error) {
    fs.rmSync(home, { recursive: true, force: true });
    throw error;
  }
}

function createResponseQueue(fixture, runtime) {
  let index = 0;
  const execute = async (_capability, strategy) => {
    const next = fixture.responses[index];
    if (next === undefined) throw new Error('fixture exhausted before runtime execution completed');
    index += 1;
    const strategyId =
      strategy.kind === 'http_request' ? strategy.request.strategy_id : strategy.strategy_id;
    if (next.strategy_id !== null && next.strategy_id !== strategyId) {
      throw new Error(`fixture response ${index} expected strategy ${next.strategy_id}, got ${strategyId}`);
    }
    // Recorded selector evidence rehydrates the live-page callback so
    // html_selector_exists outcome matchers replay without a browser.
    const { selector_matches: selectorMatches, ...response } = next.response;
    if (selectorMatches === undefined) return response;
    return {
      ...response,
      html_selector_exists: (selector) => selectorMatches[selector] === true,
    };
  };
  // Every PublicCallerV1 executor slot — node HTTP, browser navigation,
  // browser HTTP, and browser page-script — replays from the recorded
  // response queue; replay must never reach a live browser or network.
  return {
    caller: new runtime.PublicCallerV1(execute, () => 0, execute, execute, execute),
    assertExhausted: () => {
      if (index !== fixture.responses.length) {
        throw new Error(`fixture declared ${fixture.responses.length} responses but consumed ${index}`);
      }
    },
  };
}

function assertCanonicalEqual(actual, expected, label, runtime) {
  if (runtime.canonicalJson(actual) !== runtime.canonicalJson(expected)) {
    throw new Error(`${label} does not match its exact expected value`);
  }
}

async function verifyToolFixtures({ packageDirectory, entries, runtime }) {
  const packageId = path.basename(packageDirectory);
  const byVersion = new Map(entries.map((entry) => [entry.package.package.version, entry]));
  const fixtures = fixtureFiles(packageDirectory, runtime).map(({ file, fileKind }) => ({
    file,
    fileKind,
    fixture: readFixture(file, runtime),
  }));
  const coveredByVersion = new Map();
  for (const { file, fileKind, fixture } of fixtures) {
    if (fixture.kind !== fileKind) {
      throw new Error(`${path.basename(file)} declares kind ${fixture.kind}, which does not match its file name`);
    }
    const entry = byVersion.get(fixture.version);
    if (entry === undefined) {
      throw new Error(`${path.basename(file)} targets an unreleased version ${fixture.version}`);
    }
    await executeFixture(fixture, entry, runtime);
    const covered = coveredByVersion.get(fixture.version) || [];
    covered.push({ capability: fixture.capability, kind: fixture.kind });
    coveredByVersion.set(fixture.version, covered);
  }
  const problems = [];
  for (const entry of entries) {
    const version = entry.package.package.version;
    const issues = runtime.assessPackageFixtureCoverage(
      runtime.planPackageFixtureCoverage(entry.package.package.capabilities),
      coveredByVersion.get(version) || [],
    );
    for (const issue of issues) {
      problems.push(`${packageId}@${version}.${issue.capability} ${issue.message}`);
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `${problems.length} fixture coverage issues — fix all before retrying:\n${problems.join('\n')}`,
    );
  }
}

module.exports = { executeFixture, parseFixture, verifyToolFixtures };
