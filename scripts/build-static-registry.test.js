const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { parseArguments, releaseSourceVersion } = require('./build-static-registry');
const { callFixture, packageSource } = require('./test-public-package');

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

test('builder executes release fixtures before emitting a registry and exposes the resulting review projection', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'klura-static-registry-'));
  const sourceRoot = path.join(root, 'tools');
  const packageDirectory = path.join(sourceRoot, 'demo');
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
    writeFileSync(path.join(packageDirectory, 'package.source.json'), JSON.stringify(packageSource()));
    writeFileSync(path.join(packageDirectory, 'fixtures', 'lookup.json'), JSON.stringify(callFixture()));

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
    assert.equal(index.payload.packages.demo.stable_version, '1.0.0');

    execFileSync(
      process.execPath,
      [path.join(__dirname, 'package-review.js'), '--deployment', output, '--output', review],
      { stdio: 'pipe' },
    );
    const snapshot = JSON.parse(readFileSync(review, 'utf8'));
    assert.deepEqual(
      snapshot.packages.demo.versions['1.0.0'].capabilities.lookup.request_origins,
      ['https://api.example.test'],
    );

    const invalid = callFixture();
    invalid.expected.result.attempts = 2;
    writeFileSync(path.join(packageDirectory, 'fixtures', 'lookup.json'), JSON.stringify(invalid));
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
