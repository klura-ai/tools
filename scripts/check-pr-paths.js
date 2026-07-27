#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');

const [base, head] = process.argv.slice(2);
if (!base || !head) {
  throw new Error('usage: check-pr-paths.js <base-sha> <head-sha>');
}

const changed = execFileSync('git', ['diff', '--name-only', `${base}...${head}`], {
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean);
const disallowed = changed.filter((entry) => !entry.startsWith('tools/'));
if (disallowed.length > 0) {
  throw new Error(`pull requests may change only tools/: ${disallowed.join(', ')}`);
}
