const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const runtime = require('@klura/runtime/consumer');
const { parseArguments, releaseSourceVersion } = require('./build-static-registry');
const {
  collectionCallFixture,
  collectionPackageSource,
  runFixture,
} = require('./test-public-package');

test('release source paths bind immutable release filenames to their package version', () => {
  assert.equal(releaseSourceVersion('package.source.json'), null);
  assert.equal(releaseSourceVersion('releases/1.2.3/package.source.json'), '1.2.3');
  assert.throws(() => releaseSourceVersion('releases/1.2.3/other.json'), /release source/);
});

test('baseline builds can explicitly allow an empty source root', () => {
  const options = parseArguments([
    '--registry-origin',
    'https://registry.klura.ai',
    '--output',
    '/tmp/registry',
    '--source-root',
    '/tmp/source',
    '--allow-empty',
    '--unsigned',
  ]);
  assert.equal(options.allowEmpty, true);
  assert.equal(options.unsigned, true);
  assert.equal(options.sourceRoot, '/tmp/source');
});

test('a release range that excludes the building runtime fails the build before deployment', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'klura-static-registry-range-'));
  const sourceRoot = path.join(root, 'tools');
  const packageDirectory = path.join(sourceRoot, 'collection-demo');
  const output = path.join(root, 'output');
  try {
    mkdirSync(path.join(packageDirectory, 'fixtures'), { recursive: true });
    writeFileSync(
      path.join(packageDirectory, 'registry.json'),
      JSON.stringify({
        registry_catalog_schema_version: 1,
        display_name: 'Demo',
        description: 'A fixture package.',
        domains: ['example.test'],
        tags: ['fixture'],
        stable_version: '1.0.0',
        releases: [
          {
            source: 'package.source.json',
            state: 'installable',
            runtime_range: { minimum_inclusive: '99.0.0', maximum_exclusive: '100.0.0' },
          },
        ],
      }),
    );
    writeFileSync(
      path.join(packageDirectory, 'package.source.json'),
      JSON.stringify(collectionPackageSource()),
    );
    writeFileSync(
      path.join(packageDirectory, 'fixtures', 'list-items.call.json'),
      JSON.stringify(collectionCallFixture()),
    );
    writeFileSync(
      path.join(packageDirectory, 'fixtures', 'list-items.run.json'),
      JSON.stringify(runFixture()),
    );
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            path.join(__dirname, 'build-static-registry.js'),
            '--registry-origin',
            'https://registry.example.test',
            '--source-root',
            sourceRoot,
            '--output',
            output,
            '--unsigned',
          ],
          { stdio: 'pipe' },
        ),
      /runtime_range promises \[99\.0\.0, 100\.0\.0\) but the building runtime is/,
    );
    assert.equal(existsSync(output), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('builder executes release fixtures before emitting a registry and exposes the resulting review projection', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'klura-static-registry-'));
  const sourceRoot = path.join(root, 'tools');
  const packageDirectory = path.join(sourceRoot, 'collection-demo');
  const output = path.join(root, 'output');
  const review = path.join(root, 'review.json');
  try {
    mkdirSync(path.join(packageDirectory, 'fixtures'), { recursive: true });
    writeFileSync(
      path.join(packageDirectory, 'registry.json'),
      JSON.stringify({
        registry_catalog_schema_version: 1,
        display_name: 'Demo',
        description: 'A fixture package.',
        domains: ['example.test'],
        tags: ['fixture'],
        stable_version: '1.0.0',
        releases: [
          {
            source: 'package.source.json',
            state: 'installable',
            runtime_range: { minimum_inclusive: '0.0.0', maximum_exclusive: '1.0.0' },
          },
        ],
      }),
    );
    writeFileSync(
      path.join(packageDirectory, 'package.source.json'),
      JSON.stringify(collectionPackageSource()),
    );
    writeFileSync(
      path.join(packageDirectory, 'fixtures', 'list-items.call.json'),
      JSON.stringify(collectionCallFixture()),
    );
    writeFileSync(
      path.join(packageDirectory, 'fixtures', 'list-items.run.json'),
      JSON.stringify(runFixture()),
    );

    execFileSync(
      process.execPath,
      [
        path.join(__dirname, 'build-static-registry.js'),
        '--registry-origin',
        'https://registry.example.test',
        '--source-root',
        sourceRoot,
        '--output',
        output,
        '--unsigned',
      ],
      { stdio: 'pipe' },
    );
    const index = JSON.parse(readFileSync(path.join(output, 'v1', 'index.signed.json'), 'utf8'));
    assert.equal(index.payload.packages['collection-demo'].stable_version, '1.0.0');
    const registryVersion = index.payload.packages['collection-demo'].versions['1.0.0'];
    const packageBytes = readFileSync(
      path.join(output, 'v1', 'packages', `${registryVersion.package_digest}.json`),
    );
    const store = new runtime.PackageStoreV1(path.join(root, 'consumer-home'));
    assert.doesNotThrow(() =>
      store.putVerifiedPackage({
        package_id: 'collection-demo',
        version: '1.0.0',
        package_digest: registryVersion.package_digest,
        manifest_digest: registryVersion.manifest_digest,
        package_bytes: registryVersion.package_bytes,
        bytes: packageBytes,
      }),
    );

    execFileSync(
      process.execPath,
      [path.join(__dirname, 'package-review.js'), '--deployment', output, '--output', review],
      { stdio: 'pipe' },
    );
    const snapshot = JSON.parse(readFileSync(review, 'utf8'));
    assert.deepEqual(
      snapshot.packages['collection-demo'].versions['1.0.0'].capabilities.list_items.request_origins,
      ['https://api.example.test'],
    );

    const invalid = collectionCallFixture();
    invalid.expected.result.attempts = 2;
    writeFileSync(
      path.join(packageDirectory, 'fixtures', 'list-items.call.json'),
      JSON.stringify(invalid),
    );
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            path.join(__dirname, 'build-static-registry.js'),
            '--registry-origin',
            'https://registry.example.test',
            '--source-root',
            sourceRoot,
            '--output',
            path.join(root, 'invalid-output'),
            '--unsigned',
          ],
          { stdio: 'pipe' },
        ),
      /does not match its exact expected value/,
    );
    assert.equal(existsSync(path.join(root, 'invalid-output')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
