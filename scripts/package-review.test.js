const assert = require('node:assert/strict');
const test = require('node:test');
const { buildReviewSnapshot, projectStrategy } = require('./package-review');

test('review projection contains exact local egress and budget contracts, not catalog prose', () => {
  const snapshot = buildReviewSnapshot(
    {
      packages: {
        demo: {
          stable_version: '1.0.0',
          versions: {
            '1.0.0': {
              version: '1.0.0',
              state: 'installable',
              package_digest: 'a'.repeat(64),
              manifest_digest: 'b'.repeat(64),
              runtime_range: { minimum_inclusive: '1.0.0', maximum_exclusive: '2.0.0' },
            },
          },
        },
      },
    },
    () => ({
      authentication_contracts: {},
      capabilities: {
        lookup: {
          authentication: { mode: 'none' },
          request_origins: ['https://api.example.test'],
          navigation_origins: [],
          origin_traffic_policies: [
            { origin: 'https://api.example.test', max_concurrency: 1, minimum_interval_ms: 0 },
          ],
          browser_resources: null,
          max_target_requests_per_call: 2,
          max_encoded_outcome_bytes: 1024,
          call_timeouts: { per_request_timeout_ms: 1000, total_timeout_ms: 2000 },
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
              request: { strategy_id: 'lookup', method: 'GET', base_url: 'https://api.example.test' },
              replay: 'safe_read',
            },
          ],
          collection: null,
          description: 'This catalog copy must not appear in review output.',
        },
      },
    }),
  );
  assert.deepEqual(snapshot.packages.demo.versions['1.0.0'].capabilities.lookup.request_budget, {
    max_target_requests_per_call: 2,
    max_encoded_outcome_bytes: 1024,
    call_timeouts: { per_request_timeout_ms: 1000, total_timeout_ms: 2000 },
    call_retry_policy: {
      max_retries: 0,
      on: [],
      base_delay_ms: 100,
      max_delay_ms: 100,
      jitter_ratio: 0,
      honor_structural_retry_after: false,
    },
  });
  assert.equal(
    JSON.stringify(snapshot).includes('This catalog copy must not appear in review output.'),
    false,
  );
});

test('browser strategy review includes its declared actions and egress-relevant wait contract', () => {
  const strategy = projectStrategy({
    kind: 'browser_navigation',
    strategy_id: 'page',
    url: { kind: 'literal', value: 'https://example.test/products' },
    wait: { kind: 'dom_content_loaded' },
    interaction: { actions: [{ kind: 'click', target: { kind: 'selector', value: 'button' } }] },
    projection: { item_selector: 'article', cardinality: 'array', fields: {} },
    replay: 'safe_read',
  });
  assert.deepEqual(strategy, {
    kind: 'browser_navigation',
    strategy_id: 'page',
    url: { kind: 'literal', value: 'https://example.test/products' },
    wait: { kind: 'dom_content_loaded' },
    interaction: { actions: [{ kind: 'click', target: { kind: 'selector', value: 'button' } }] },
    replay: 'safe_read',
  });
});
