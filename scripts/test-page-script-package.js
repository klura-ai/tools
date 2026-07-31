'use strict';

// One reviewed browser_page_script package for registry tooling tests: the
// replay harness proves page-script fixtures stay on the stubbed response
// queue, and the review tests prove the program source reaches the snapshot.

const PAGE_SCRIPT_SOURCE =
  'async (args) => await (await fetch(`/products?id=${encodeURIComponent(args.id)}`)).json()';

function pageScriptPackageValue(runtime) {
  const value = {
    package_schema_version: 1,
    package_id: 'shop-example',
    version: '1.0.0',
    manifest_digest: '0'.repeat(64),
    authentication_contracts: {},
    capabilities: {
      get_product: {
        description: 'Get one public product.',
        visibility: 'public',
        effect: 'read',
        authentication: { mode: 'none' },
        request_origins: [],
        navigation_origins: ['https://shop.example.test'],
        origin_traffic_policies: [
          {
            origin: 'https://shop.example.test',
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
        browser_resources: {
          egress_rules: [
            {
              rule_id: 'document',
              phase: 'navigation',
              origin: 'https://shop.example.test',
              methods: ['GET'],
              route: {
                path: { kind: 'prefix', value: '/' },
                query: { kind: 'keys', required: [], allowed: ['id'] },
              },
              resource_types: ['document'],
              max_requests: 2,
              max_encoded_request_body_bytes: 0,
              max_encoded_response_bytes: 65_536,
            },
            {
              rule_id: 'product_script',
              phase: 'page_script',
              origin: 'https://shop.example.test',
              methods: ['GET'],
              route: {
                path: { kind: 'exact', value: '/products' },
                query: { kind: 'keys', required: ['id'], allowed: ['id'] },
              },
              resource_types: ['fetch', 'xhr'],
              max_requests: 1,
              max_encoded_request_body_bytes: 0,
              max_encoded_response_bytes: 65_536,
            },
          ],
          max_requests_per_browser_task: 3,
          max_encoded_request_body_bytes_per_browser_task: 0,
          max_encoded_response_bytes_per_browser_task: 131_072,
          max_proxy_wire_bytes_per_browser_task: 262_144,
          max_single_request_body_bytes: 0,
          max_single_response_bytes: 65_536,
          service_workers: 'block',
          downloads: 'block',
          popups: 'block',
          websockets: 'block',
          webtransport: 'block',
          webrtc_direct_egress: 'block',
          browser_cache: 'block',
        },
        max_target_requests_per_call: 3,
        max_encoded_outcome_bytes: 16_384,
        call_timeouts: { per_request_timeout_ms: 5_000, total_timeout_ms: 5_000 },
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
            kind: 'browser_page_script',
            strategy_id: 'product_script',
            url: {
              op: 'concat',
              values: [
                { op: 'literal', value: 'https://shop.example.test/product?id=' },
                { op: 'url_encode', value: { op: 'input', pointer: '/id' } },
              ],
            },
            wait: { kind: 'dom_content_loaded' },
            interaction: null,
            program: {
              source: PAGE_SCRIPT_SOURCE,
              source_digest: runtime.sha256Digest(PAGE_SCRIPT_SOURCE),
              arguments: { op: 'object', fields: { id: { op: 'input', pointer: '/id' } } },
              result_shape: { kind: 'object', required_keys: ['item', 'ok'] },
              expect: {
                wait: null,
                egress_rule_ids: ['product_script'],
                minimum_matching_requests: 1,
                maximum_matching_requests: 1,
              },
              request_body_limits: {
                max_encoded_request_body_bytes_per_script: 0,
                max_single_request_body_bytes: 0,
                max_encoded_request_body_bytes_by_rule: { product_script: 0 },
              },
            },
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
                case_id: 'success_case',
                strategy_ids: ['product_script'],
                matcher: {
                  op: 'all',
                  items: [
                    { op: 'status_in', values: [200] },
                    {
                      op: 'json_pointer',
                      pointer: '/ok',
                      test: 'equals',
                      value: true,
                      expected_type: null,
                    },
                  ],
                },
                projection: { kind: 'json_pointer', pointer: '/item' },
                assertions: [
                  {
                    assertion_id: 'returned_id',
                    kind: 'input_output_equal',
                    input_pointer: '/id',
                    output_pointer: '/id',
                  },
                ],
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
  value.manifest_digest = runtime.calculatePublicToolPackageManifestDigest(value);
  return value;
}

function pageScriptCompiledEntry(runtime) {
  const rawPackage = pageScriptPackageValue(runtime);
  return {
    package: {
      package: runtime.parsePublicToolPackage(rawPackage),
      bytes: Buffer.from(runtime.canonicalJson(rawPackage)),
    },
    registry_version: {
      runtime_range: { minimum_inclusive: '0.0.0', maximum_exclusive: '1.0.0' },
    },
  };
}

function pageScriptCallFixture() {
  return {
    fixture_schema_version: 1,
    kind: 'call',
    version: '1.0.0',
    capability: 'get_product',
    input: { id: '42' },
    responses: [
      {
        strategy_id: 'product_script',
        response: {
          status: 200,
          headers: { 'content-type': 'application/json' },
          media_type: 'application/json',
          body_kind: 'json_object',
          body: { ok: true, item: { id: '42' } },
          target_requests: 1,
        },
      },
    ],
    expected: {
      result: {
        kind: 'outcome',
        outcome_id: 'success',
        outcome_class: 'success',
        case_id: 'success_case',
        data: { id: '42' },
        retry_after_ms: null,
        attempts: 1,
      },
    },
    caller_bounds: null,
    input_mode_id: null,
  };
}

module.exports = {
  PAGE_SCRIPT_SOURCE,
  pageScriptCallFixture,
  pageScriptCompiledEntry,
  pageScriptPackageValue,
};
