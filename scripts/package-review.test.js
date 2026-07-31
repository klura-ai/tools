const assert = require('node:assert/strict');
const test = require('node:test');
const runtime = require('@klura/runtime/consumer');
const { buildReviewSnapshot, projectStrategy } = require('./package-review');
const { packageSource } = require('./test-public-package');
const {
  PAGE_SCRIPT_SOURCE,
  pageScriptCompiledEntry,
  pageScriptPackageValue,
} = require('./test-page-script-package');

function parsedPackage(source = packageSource()) {
  const rawPackage = { ...source.package, manifest_digest: '0'.repeat(64) };
  rawPackage.manifest_digest = runtime.calculatePublicToolPackageManifestDigest(rawPackage);
  return runtime.parsePublicToolPackage(rawPackage);
}

function registryIndexFor(toolPackage, bytes) {
  return runtime.parseRegistryIndex({
    registry_schema_version: 1,
    generated_at: '2026-07-27T00:00:00Z',
    expires_at: '2026-07-28T00:00:00Z',
    packages: {
      [toolPackage.package_id]: {
        package_id: toolPackage.package_id,
        display_name: 'Demo',
        description: 'This catalog copy must not appear in review output.',
        domains: ['example.test'],
        tags: ['demo'],
        stable_version: toolPackage.version,
        versions: {
          [toolPackage.version]: {
            version: toolPackage.version,
            state: 'installable',
            package_url: `https://registry.example.test/v1/packages/${runtime.sha256Digest(bytes)}.json`,
            package_bytes: bytes.byteLength,
            package_digest: runtime.sha256Digest(bytes),
            manifest_digest: toolPackage.manifest_digest,
            runtime_range: { minimum_inclusive: '0.6.3', maximum_exclusive: '0.7.0' },
            capabilities: Object.fromEntries(
              Object.entries(toolPackage.capabilities).map(([capabilityId, capability]) => [
                capabilityId,
                {
                  description: capability.description,
                  run_supported: capability.collection !== null,
                  transports: ['http_node'],
                },
              ]),
            ),
          },
        },
      },
    },
  });
}

test('review projection contains exact egress and budget contracts, not catalog prose', () => {
  const toolPackage = parsedPackage();
  const bytes = Buffer.from(runtime.canonicalJson(toolPackage));
  const snapshot = buildReviewSnapshot(registryIndexFor(toolPackage, bytes), () => toolPackage);
  const projected = snapshot.packages.demo.versions['1.0.0'].capabilities.lookup;
  assert.deepEqual(projected.request_budget, {
    max_target_requests_per_call: 1,
    max_encoded_outcome_bytes: 1024,
    call_timeouts: { per_request_timeout_ms: 1000, total_timeout_ms: 1000 },
    call_retry_policy: {
      max_retries: 0,
      on: [],
      base_delay_ms: 100,
      max_delay_ms: 100,
      jitter_ratio: 0,
      honor_structural_retry_after: false,
    },
  });
  assert.deepEqual(projected.request_origins, ['https://api.example.test']);
  assert.equal(Object.hasOwn(projected, 'input_schema'), true);
  assert.equal(Object.hasOwn(projected, 'outcomes'), true);
  assert.equal(
    JSON.stringify(snapshot).includes('This catalog copy must not appear in review output.'),
    false,
  );
});

test('an http strategy review carries the complete typed request', () => {
  const strategy = projectStrategy(parsedPackage().capabilities.lookup.strategies[0]);
  assert.equal(strategy.kind, 'http_request');
  assert.equal(strategy.request.strategy_id, 'lookup_request');
  assert.deepEqual(strategy.request.endpoint, { op: 'literal', value: '/items' });
  assert.deepEqual(strategy.request.query, { id: { op: 'input', pointer: '/id' } });
  assert.deepEqual(strategy.projection, { kind: 'json' });
  assert.deepEqual(strategy.prerequisites, []);
  assert.equal(strategy.replay, 'safe_read');
});

test('a page-script strategy review carries the exact program source and limits', () => {
  const entry = pageScriptCompiledEntry(runtime);
  const strategy = projectStrategy(entry.package.package.capabilities.get_product.strategies[0]);
  assert.equal(strategy.kind, 'browser_page_script');
  assert.equal(strategy.program.source, PAGE_SCRIPT_SOURCE);
  assert.equal(strategy.program.source_digest, runtime.sha256Digest(PAGE_SCRIPT_SOURCE));
  assert.deepEqual(strategy.program.expect.egress_rule_ids, ['product_script']);
  assert.deepEqual(strategy.program.request_body_limits.max_encoded_request_body_bytes_by_rule, {
    product_script: 0,
  });
});

test('a page-script package snapshot renders the program source for the reviewer', () => {
  const rawPackage = pageScriptPackageValue(runtime);
  const toolPackage = runtime.parsePublicToolPackage(rawPackage);
  const bytes = Buffer.from(runtime.canonicalJson(rawPackage));
  const snapshot = buildReviewSnapshot(registryIndexFor(toolPackage, bytes), () => toolPackage);
  assert.equal(snapshot.review_schema_version, runtime.REVIEW_PROJECTION_SCHEMA_VERSION);
  assert.equal(
    JSON.stringify(snapshot).includes(JSON.stringify(PAGE_SCRIPT_SOURCE).slice(1, -1)),
    true,
    'the review snapshot must contain the exact page-script source',
  );
});
