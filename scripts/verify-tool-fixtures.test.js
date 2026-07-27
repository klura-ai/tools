const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const runtime = require('@klura/runtime/consumer');
const { executeFixture, parseFixture, verifyToolFixtures } = require('./verify-tool-fixtures');

function callFixture() {
  return {
    fixture_schema_version: 1,
    kind: 'call',
    version: '1.0.0',
    capability: 'lookup',
    input: { id: '42' },
    responses: [
      {
        strategy_id: 'lookup_request',
        response: {
          status: 200,
          headers: { 'content-type': 'application/json' },
          media_type: 'application/json',
          body_kind: 'json_object',
          body: { id: '42' },
          target_requests: 1,
        },
      },
    ],
    expected: {
      result: {
        kind: 'outcome',
        outcome_id: 'success',
        outcome_class: 'success',
        case_id: 'response_success',
        data: { id: '42' },
        retry_after_ms: null,
        attempts: 1,
      },
    },
    caller_bounds: null,
    input_mode_id: null,
  };
}

function entry() {
  const rawPackage = {
    package_schema_version: 1,
    package_id: 'demo',
    version: '1.0.0',
    manifest_digest: '0'.repeat(64),
    authentication_contracts: {},
    capabilities: {
      lookup: {
        description: 'Look up one public item.',
        visibility: 'public',
        effect: 'read',
        authentication: { mode: 'none' },
        request_origins: ['https://api.example.test'],
        navigation_origins: [],
        origin_traffic_policies: [
          {
            origin: 'https://api.example.test',
            max_concurrency: 1,
            requests_per_second: 1,
            burst: 1,
            min_delay_ms: 0,
            max_redirect_hops: 2,
            circuit_breaker: {
              transient_failure_threshold: 2,
              transient_window_ms: 30_000,
              cooldown_ms: 60_000,
            },
          },
        ],
        browser_resources: null,
        max_target_requests_per_call: 1,
        max_encoded_outcome_bytes: 1_024,
        call_timeouts: { per_request_timeout_ms: 1_000, total_timeout_ms: 1_000 },
        input_schema: {
          type: 'object',
          properties: { id: { type: 'string', minLength: 1 } },
          required: ['id'],
          additionalProperties: false,
        },
        call_retry_policy: {
          max_retries: 0,
          on: [],
          base_delay_ms: 100,
          max_delay_ms: 100,
          jitter_ratio: 0,
          honor_structural_retry_after: false,
        },
        strategies: [
          {
            kind: 'http_request',
            context: 'node',
            request: {
              strategy_id: 'lookup_request',
              method: 'GET',
              base_url: 'https://api.example.test',
              endpoint: { op: 'literal', value: '/items' },
              headers: { accept: { op: 'literal', value: 'application/json' } },
              query: { id: { op: 'input', pointer: '/id' } },
              body: null,
              response_body_limit_bytes: 1_024,
            },
            projection: { kind: 'json' },
            prerequisites: [],
            replay: 'safe_read',
          },
        ],
        outcomes: [
          {
            outcome_id: 'success',
            class: 'success',
            output_schema: {
              type: 'object',
              properties: { id: { type: 'string' } },
              required: ['id'],
              additionalProperties: false,
            },
            cases: [
              {
                case_id: 'response_success',
                strategy_ids: ['lookup_request'],
                matcher: {
                  op: 'all',
                  items: [
                    { op: 'status_in', values: [200] },
                    { op: 'body_kind', value: 'json_object' },
                  ],
                },
                projection: { kind: 'body' },
                assertions: [],
                retry_after: null,
              },
            ],
          },
        ],
        control: null,
        collection: null,
      },
    },
  };
  rawPackage.manifest_digest = runtime.calculatePublicToolPackageManifestDigest(rawPackage);
  const toolPackage = runtime.parsePublicToolPackage(rawPackage);
  return {
    package: {
      package: toolPackage,
      bytes: Buffer.from(runtime.canonicalJson(rawPackage)),
    },
    registry_version: {
      runtime_range: { minimum_inclusive: '0.0.0', maximum_exclusive: '1.0.0' },
    },
  };
}

test('call fixtures use the public caller and compare exact typed outcomes', async () => {
  await executeFixture(parseFixture(callFixture(), 'fixture', runtime), entry(), runtime);
});

test('fixture parser rejects a call fixture that carries run-only values', () => {
  const invalid = callFixture();
  invalid.input_mode_id = 'by_id';
  assert.throws(
    () => parseFixture(invalid, 'fixture', runtime),
    /call fixtures must set caller_bounds and input_mode_id to null/,
  );
});

test('every released capability needs a call fixture', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'klura-tool-fixtures-'));
  try {
    writeFileSync(path.join(directory, 'fixtures.json'), '{}');
    const fixtures = path.join(directory, 'fixtures');
    require('node:fs').mkdirSync(fixtures);
    writeFileSync(path.join(fixtures, 'lookup.json'), JSON.stringify(callFixture()));
    await verifyToolFixtures({ packageDirectory: directory, entries: [entry()], runtime });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
