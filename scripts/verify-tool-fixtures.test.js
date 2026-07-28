const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const runtime = require('@klura/runtime/consumer');
const { executeFixture, parseFixture, verifyToolFixtures } = require('./verify-tool-fixtures');
const {
  callFixture,
  collectionCallFixture,
  collectionPackageSource,
  compiledEntry,
  runFixture,
} = require('./test-public-package');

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

test('run fixtures execute one collection through the durable scraper and compare committed items', async () => {
  await executeFixture(
    parseFixture(runFixture(), 'fixture', runtime),
    compiledEntry(runtime, collectionPackageSource()),
    runtime,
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

test('a collection capability needs both its scalar and run fixtures', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'klura-tool-fixtures-'));
  try {
    const fixtures = path.join(directory, 'fixtures');
    require('node:fs').mkdirSync(fixtures);
    writeFileSync(path.join(fixtures, 'lookup.json'), JSON.stringify(collectionCallFixture()));
    await assert.rejects(
      () =>
        verifyToolFixtures({
          packageDirectory: directory,
          entries: [compiledEntry(runtime, collectionPackageSource())],
          runtime,
        }),
      /has no run fixture/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
