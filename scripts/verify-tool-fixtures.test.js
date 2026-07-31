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
const {
  pageScriptCallFixture,
  pageScriptCompiledEntry,
  pageScriptPackageValue,
} = require('./test-page-script-package');

function selectorMatcherEntry(selectorPackageValue) {
  const value = selectorPackageValue(runtime);
  value.capabilities.get_product.outcomes[0].cases[0].matcher.items.push({
    op: 'html_selector_exists',
    selector: 'main > h1',
  });
  value.manifest_digest = runtime.calculatePublicToolPackageManifestDigest(value);
  return {
    package: {
      package: runtime.parsePublicToolPackage(value),
      bytes: Buffer.from(runtime.canonicalJson(value)),
    },
    registry_version: {
      runtime_range: { minimum_inclusive: '0.0.0', maximum_exclusive: '1.0.0' },
    },
  };
}

test('call fixtures use the public caller and compare exact typed outcomes', async () => {
  await executeFixture(parseFixture(callFixture(), 'fixture', runtime), compiledEntry(runtime), runtime);
});

test('page-script fixtures replay from the stubbed response queue, never a live browser', async () => {
  const entry = pageScriptCompiledEntry(runtime);
  assert.equal(
    entry.package.package.capabilities.get_product.strategies[0].kind,
    'browser_page_script',
  );
  await executeFixture(parseFixture(pageScriptCallFixture(), 'fixture', runtime), entry, runtime);
});

test('selector-matched outcome cases replay from recorded selector evidence', async () => {
  const entry = selectorMatcherEntry(pageScriptPackageValue);
  const fixture = pageScriptCallFixture();
  fixture.responses[0].response.selector_matches = { 'main > h1': true };
  await executeFixture(parseFixture(fixture, 'fixture', runtime), entry, runtime);
});

test('a selector-matched outcome case fails replay when its evidence is absent', async () => {
  const entry = selectorMatcherEntry(pageScriptPackageValue);
  const fixture = pageScriptCallFixture();
  await assert.rejects(
    () => executeFixture(parseFixture(fixture, 'fixture', runtime), entry, runtime),
    /does not match its exact expected value/,
  );
});

test('a page-script replay consumes exactly the declared responses', async () => {
  const fixture = pageScriptCallFixture();
  fixture.responses.push(fixture.responses[0]);
  await assert.rejects(
    () =>
      executeFixture(parseFixture(fixture, 'fixture', runtime), pageScriptCompiledEntry(runtime), runtime),
    /declared 2 responses but consumed 1/,
  );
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
    writeFileSync(path.join(fixtures, 'lookup.call.json'), JSON.stringify(callFixture()));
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
    writeFileSync(path.join(fixtures, 'lookup.call.json'), JSON.stringify(collectionCallFixture()));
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

test('a fixture file name must declare the kind the fixture carries', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'klura-tool-fixtures-'));
  try {
    const fixtures = path.join(directory, 'fixtures');
    require('node:fs').mkdirSync(fixtures);
    writeFileSync(path.join(fixtures, 'lookup.call.json'), JSON.stringify(runFixture()));
    await assert.rejects(
      () =>
        verifyToolFixtures({
          packageDirectory: directory,
          entries: [compiledEntry(runtime, collectionPackageSource())],
          runtime,
        }),
      /does not match its file name/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a noncanonical fixture file name is rejected before parsing', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'klura-tool-fixtures-'));
  try {
    const fixtures = path.join(directory, 'fixtures');
    require('node:fs').mkdirSync(fixtures);
    writeFileSync(path.join(fixtures, 'lookup.json'), JSON.stringify(callFixture()));
    await assert.rejects(
      () =>
        verifyToolFixtures({ packageDirectory: directory, entries: [compiledEntry(runtime)], runtime }),
      /must end with \.call\.json or \.run\.json/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
