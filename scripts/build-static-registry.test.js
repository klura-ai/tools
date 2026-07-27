const assert = require('node:assert/strict');
const test = require('node:test');
const { parseArguments, releaseSourceVersion } = require('./build-static-registry');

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
