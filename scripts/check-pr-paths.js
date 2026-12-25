#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { CASES_FILE } = require('./live-cases');

function isAllowedToolPath(file) {
  const { isAllowedToolsRepositoryPath } = require('@klura/runtime/factory-compiler');
  // The live cases sit beside the files the runtime's package layout names.
  const besideManifest = file.endsWith(`/${CASES_FILE}`)
    ? `${path.posix.dirname(file)}/registry.json`
    : file;
  return isAllowedToolsRepositoryPath(besideManifest);
}

function assertAllowedToolPaths(changed) {
  const disallowed = changed.filter((file) => !isAllowedToolPath(file));
  if (disallowed.length > 0) {
    throw new Error(
      `pull requests may change only package source, release source, registry metadata, fixtures, or live cases: ${disallowed.join(', ')}`,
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
