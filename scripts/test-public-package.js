'use strict';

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

function packageSource() {
  return {
    package_source_schema_version: 1,
    package: {
      package_schema_version: 1,
      package_id: 'demo',
      version: '1.0.0',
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
    },
  };
}

function collectionPackageSource() {
  const source = packageSource();
  const capability = source.package.capabilities.lookup;
  delete source.package.capabilities.lookup;
  source.package.package_id = 'collection-demo';
  capability.strategies[0].request.strategy_id = 'list_items_request';
  capability.outcomes[0].output_schema = {
    type: 'object',
    properties: {
      item: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
        additionalProperties: false,
      },
    },
    required: ['item'],
    additionalProperties: false,
  };
  capability.outcomes[0].cases[0].strategy_ids = ['list_items_request'];
  capability.collection = {
    collection_schema_version: 1,
    input_modes: {
      ordered_mode_ids: ['by_id'],
      conflict_policy: 'reject',
      modes: [
        {
          id: 'by_id',
          populated_when: { op: 'exists', ref: { from: 'args', pointer: '/id' } },
          roots: [
            {
              task_kind: 'list_page',
              seed: {
                kind: 'once',
                input: { id: { op: 'get', from: 'args', pointer: '/id' } },
                start_url: null,
              },
            },
          ],
        },
      ],
    },
    start_url_templates: [],
    item_schema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    },
    item_identity: { pointers: ['/id'] },
    inline_output_bound: null,
    semantic_stops: [],
    csv_columns: null,
    task_kinds: [
      {
        id: 'list_page',
        capability: 'list_items',
        task_role: 'page',
        page_outcome_ids: ['success'],
        terminal_outcome_ids: [],
        emit: {
          items_pointer: '/item',
          cardinality: 'one',
          projection: { op: 'get', from: 'raw_item', pointer: '' },
          limit: null,
        },
        pagination: null,
        fanout: [],
        on_failure: 'stop_run',
      },
    ],
    max_fanout_depth: 0,
    run_policy: {
      max_concurrency: 1,
      per_request_timeout_ms: 1_000,
      total_timeout_ms: 5_000,
      max_requests: 5,
      max_tasks: 5,
      max_pages: 5,
      max_items: 5,
      max_encoded_item_bytes: 512,
      max_output_bytes: 10_000,
      retry: {
        max_retries: 0,
        on: [],
        base_delay_ms: 100,
        max_delay_ms: 100,
        jitter_ratio: 0,
        honor_structural_retry_after: false,
      },
      durable: {
        max_frontier_bytes: 1_000,
        max_data_spool_bytes: 10_000,
        max_journal_bytes: 393_432,
        max_journal_frames: 100,
        max_reorder_buffer_bytes: 1_000,
        max_local_state_bytes: 100_000,
      },
    },
  };
  source.package.capabilities.list_items = capability;
  return source;
}

function collectionCallFixture() {
  const fixture = callFixture();
  fixture.capability = 'list_items';
  fixture.responses[0].strategy_id = 'list_items_request';
  fixture.responses[0].response.body = { item: { id: '42' } };
  fixture.expected.result.data = { item: { id: '42' } };
  return fixture;
}

function runFixture() {
  const fixture = collectionCallFixture();
  fixture.kind = 'run';
  fixture.caller_bounds = {};
  fixture.input_mode_id = 'by_id';
  fixture.expected = {
    result: {
      kind: 'scrape_outcome',
      stop: { kind: 'source_exhausted' },
      summary: {
        items_emitted: 1,
        items_duplicate: 0,
        tasks_completed: 1,
        tasks_failed: 0,
        target_requests: 1,
      },
    },
    items: [{ id: '42' }],
  };
  return fixture;
}

function compiledEntry(runtime, source = packageSource()) {
  const rawPackage = { ...source.package, manifest_digest: '0'.repeat(64) };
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

module.exports = {
  callFixture,
  collectionCallFixture,
  collectionPackageSource,
  compiledEntry,
  packageSource,
  runFixture,
};
