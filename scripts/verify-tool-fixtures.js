#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FIXTURE_SCHEMA_VERSION = 1;
const FIXTURE_MAXIMUM_BYTES = 512 * 1024;
const FIXTURE_MAXIMUM_RESPONSES = 128;
const FIXTURE_RUN_ID = 'run_v1_00000000000000000000000000000000';
const FIXTURE_OPERATION_ID = 'op_v1_00000000000000000000000000000000';

function parseExactRecord(value, field, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field} must be an object`);
  }
  const record = value;
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) throw new Error(`${field}.${key} is not allowed`);
  }
  for (const key of keys) {
    if (!Object.hasOwn(record, key)) throw new Error(`${field}.${key} is required`);
  }
  return record;
}

function parseFixture(value, field, runtime) {
  const header = parseExactRecord(value, field, [
    'fixture_schema_version',
    'kind',
    'version',
    'capability',
    'input',
    'responses',
    'expected',
    'caller_bounds',
    'input_mode_id',
  ]);
  if (header.fixture_schema_version !== FIXTURE_SCHEMA_VERSION) {
    throw new Error(`${field}.fixture_schema_version must be ${FIXTURE_SCHEMA_VERSION}`);
  }
  if (header.kind !== 'call' && header.kind !== 'run') {
    throw new Error(`${field}.kind must be call or run`);
  }
  if (typeof header.version !== 'string' || header.version.length === 0) {
    throw new Error(`${field}.version must be a non-empty string`);
  }
  if (typeof header.capability !== 'string' || header.capability.length === 0) {
    throw new Error(`${field}.capability must be a non-empty string`);
  }
  runtime.assertJsonValue(header.input, `${field}.input`);
  if (!Array.isArray(header.responses) || header.responses.length === 0) {
    throw new Error(`${field}.responses must contain at least one response`);
  }
  if (header.responses.length > FIXTURE_MAXIMUM_RESPONSES) {
    throw new Error(`${field}.responses exceeds ${FIXTURE_MAXIMUM_RESPONSES}`);
  }
  const responses = header.responses.map((entry, index) =>
    parseFixtureResponse(entry, `${field}.responses[${index}]`, runtime),
  );
  if (header.kind === 'call') {
    if (header.caller_bounds !== null || header.input_mode_id !== null) {
      throw new Error(`${field} call fixtures must set caller_bounds and input_mode_id to null`);
    }
    const expected = parseExactRecord(header.expected, `${field}.expected`, ['result']);
    runtime.assertJsonValue(expected.result, `${field}.expected.result`);
    return {
      kind: 'call',
      version: header.version,
      capability: header.capability,
      input: header.input,
      responses,
      expected: { result: expected.result },
    };
  }
  runtime.assertJsonValue(header.caller_bounds, `${field}.caller_bounds`);
  if (header.input_mode_id !== null && typeof header.input_mode_id !== 'string') {
    throw new Error(`${field}.input_mode_id must be a string or null`);
  }
  const expected = parseExactRecord(header.expected, `${field}.expected`, ['result', 'items']);
  runtime.assertJsonValue(expected.result, `${field}.expected.result`);
  if (!Array.isArray(expected.items)) throw new Error(`${field}.expected.items must be an array`);
  runtime.assertJsonValue(expected.items, `${field}.expected.items`);
  return {
    kind: 'run',
    version: header.version,
    capability: header.capability,
    input: header.input,
    responses,
    caller_bounds: header.caller_bounds,
    input_mode_id: header.input_mode_id,
    expected: { result: expected.result, items: expected.items },
  };
}

function parseFixtureResponse(value, field, runtime) {
  const record = parseExactRecord(value, field, ['strategy_id', 'response']);
  if (record.strategy_id !== null && typeof record.strategy_id !== 'string') {
    throw new Error(`${field}.strategy_id must be a string or null`);
  }
  const response = parseExactRecord(record.response, `${field}.response`, [
    'status',
    'headers',
    'media_type',
    'body_kind',
    'body',
    'target_requests',
  ]);
  if (!Number.isSafeInteger(response.status) || response.status < 100 || response.status > 599) {
    throw new Error(`${field}.response.status must be an HTTP status`);
  }
  if (!response.headers || typeof response.headers !== 'object' || Array.isArray(response.headers)) {
    throw new Error(`${field}.response.headers must be an object`);
  }
  for (const [name, header] of Object.entries(response.headers)) {
    if (name !== name.toLowerCase() || typeof header !== 'string') {
      throw new Error(`${field}.response.headers must use lowercase string header values`);
    }
  }
  if (response.media_type !== null && typeof response.media_type !== 'string') {
    throw new Error(`${field}.response.media_type must be a string or null`);
  }
  if (response.body_kind !== 'json_object' && response.body_kind !== 'json_array') {
    throw new Error(`${field}.response.body_kind must be json_object or json_array`);
  }
  if (
    (response.body_kind === 'json_object' &&
      (!response.body || typeof response.body !== 'object' || Array.isArray(response.body))) ||
    (response.body_kind === 'json_array' && !Array.isArray(response.body))
  ) {
    throw new Error(`${field}.response.body does not match body_kind`);
  }
  runtime.assertJsonValue(response.body, `${field}.response.body`);
  if (!Number.isSafeInteger(response.target_requests) || response.target_requests < 1) {
    throw new Error(`${field}.response.target_requests must be a positive integer`);
  }
  return {
    strategy_id: record.strategy_id,
    response: {
      status: response.status,
      headers: response.headers,
      media_type: response.media_type,
      body_kind: response.body_kind,
      body: response.body,
      target_requests: response.target_requests,
    },
  };
}

function fixtureFiles(packageDirectory) {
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
      return path.join(directory, entry.name);
    });
}

function readFixture(file, runtime) {
  const stats = fs.lstatSync(file);
  if (!stats.isFile() || stats.isSymbolicLink()) throw new Error(`${file} must be a regular file`);
  return parseFixture(
    runtime.parseStrictJson(fs.readFileSync(file), `fixture ${path.basename(file)}`, FIXTURE_MAXIMUM_BYTES, 12),
    `fixture ${path.basename(file)}`,
    runtime,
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
    return next.response;
  };
  return {
    caller: new runtime.PublicCallerV1(execute, () => 0, execute, execute),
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
  const fixtures = fixtureFiles(packageDirectory).map((file) => ({ file, fixture: readFixture(file, runtime) }));
  const coverage = new Set();
  for (const { file, fixture } of fixtures) {
    const entry = byVersion.get(fixture.version);
    if (entry === undefined) {
      throw new Error(`${path.basename(file)} targets an unreleased version ${fixture.version}`);
    }
    await executeFixture(fixture, entry, runtime);
    coverage.add(`${fixture.version}\u0000${fixture.capability}\u0000${fixture.kind}`);
  }
  for (const entry of entries) {
    for (const [capabilityId, capability] of Object.entries(entry.package.package.capabilities)) {
      const prefix = `${entry.package.package.version}\u0000${capabilityId}\u0000`;
      if (!coverage.has(`${prefix}call`)) {
        throw new Error(`${packageId}@${entry.package.package.version}.${capabilityId} has no call fixture`);
      }
      if (capability.collection !== null && !coverage.has(`${prefix}run`)) {
        throw new Error(`${packageId}@${entry.package.package.version}.${capabilityId} has no run fixture`);
      }
    }
  }
}

module.exports = { executeFixture, parseFixture, verifyToolFixtures };
