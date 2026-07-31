#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');

function isAllowedToolPath(file) {
  return require('@klura/runtime/factory-compiler').isAllowedToolsRepositoryPath(file);
}

function assertAllowedToolPaths(changed) {
  const disallowed = changed.filter((file) => !isAllowedToolPath(file));
  if (disallowed.length > 0) {
    throw new Error(
      `pull requests may change only package source, release source, registry metadata, or fixtures: ${disallowed.join(', ')}`,
    );
  }
}

function main(argv) {
  const [base, head] = argv;
  if (!base || !head) {
    throw new Error('usage: check-pr-paths.js <base-sha> <head-sha>');
  }
  const changed = execFileSync('git', ['diff', '--name-only', `${base}...${head}`], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);
  assertAllowedToolPaths(changed);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { assertAllowedToolPaths, isAllowedToolPath };
