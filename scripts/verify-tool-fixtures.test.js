const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const runtime = require('@klura/runtime/consumer');
const { executeFixture, parseFixture, verifyToolFixtures } = require('./verify-tool-fixtures');
const { callFixture, compiledEntry } = require('./test-public-package');

test('call fixtures use the public caller and compare exact typed outcomes', async () => {
  await executeFixture(parseFixture(callFixture(), 'fixture', runtime), compiledEntry(runtime), runtime);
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
    await verifyToolFixtures({ packageDirectory: directory, entries: [compiledEntry(runtime)], runtime });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
