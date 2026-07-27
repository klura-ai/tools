const assert = require('node:assert/strict');
const test = require('node:test');
const { assertAllowedToolPaths, isAllowedToolPath } = require('./check-pr-paths');

test('allows only source, release, metadata, and fixture paths for one tool package', () => {
  const allowed = [
    'tools/ikea/registry.json',
    'tools/ikea/package.source.json',
    'tools/ikea/releases/1.0.0/package.source.json',
    'tools/ikea/fixtures/product-found.json',
  ];
  assert.doesNotThrow(() => assertAllowedToolPaths(allowed));
  for (const file of allowed) assert.equal(isAllowedToolPath(file), true);
});

test('rejects workflow, script, and unreviewed package files', () => {
  for (const file of [
    '.github/workflows/tool-pr-checks.yml',
    'scripts/build-static-registry.js',
    'tools/ikea/README.md',
    'tools/ikea/fixtures/nested/product-found.json',
    'tools/ikea/releases/1.0.0/notes.json',
  ]) {
    assert.equal(isAllowedToolPath(file), false);
    assert.throws(() => assertAllowedToolPaths([file]), /pull requests may change only/);
  }
});
