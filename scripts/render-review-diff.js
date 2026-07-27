#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--base' || argument === '--head' || argument === '--output') {
      if (options[argument] !== undefined) throw new Error(`duplicate ${argument}`);
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value`);
      options[argument] = value;
      index += 1;
      continue;
    }
    if (argument === '--help') {
      process.stdout.write('usage: render-review-diff.js --base <review.json> --head <review.json> [--output <file>]\n');
      process.exit(0);
    }
    throw new Error(`unknown argument ${argument}`);
  }
  if (!options['--base'] || !options['--head']) throw new Error('--base and --head are required');
  return {
    base: path.resolve(options['--base']),
    head: path.resolve(options['--head']),
    output: options['--output'] === undefined ? null : path.resolve(options['--output']),
  };
}

function parseReviewSnapshot(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field} must be an object`);
  }
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== 'packages' || keys[1] !== 'review_schema_version') {
    throw new Error(`${field} must contain only review_schema_version and packages`);
  }
  if (value.review_schema_version !== 1) throw new Error(`${field}.review_schema_version must be 1`);
  if (!value.packages || typeof value.packages !== 'object' || Array.isArray(value.packages)) {
    throw new Error(`${field}.packages must be an object`);
  }
  return value;
}

function diffValues(base, head, pointer = '') {
  if (samePrimitive(base, head)) return [];
  if (Array.isArray(base) && Array.isArray(head)) {
    const differences = [];
    const maximum = Math.max(base.length, head.length);
    for (let index = 0; index < maximum; index += 1) {
      differences.push(...diffValues(base[index], head[index], `${pointer}/${index}`));
    }
    return differences;
  }
  if (isRecord(base) && isRecord(head)) {
    const differences = [];
    const keys = [...new Set([...Object.keys(base), ...Object.keys(head)])].sort((left, right) =>
      left.localeCompare(right),
    );
    for (const key of keys) {
      differences.push(...diffValues(base[key], head[key], `${pointer}/${escapePointer(key)}`));
    }
    return differences;
  }
  return [{ pointer: pointer || '/', base, head }];
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function samePrimitive(base, head) {
  return base === head && (!isRecord(base) && !Array.isArray(base));
}

function escapePointer(value) {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

function renderValue(value, canonicalJson) {
  const text = value === undefined ? 'absent' : canonicalJson(value);
  return `\`${text.replaceAll('`', '\\`').replaceAll('|', '\\|')}\``;
}

function renderReviewDiff(base, head, canonicalJson = JSON.stringify) {
  const differences = diffValues(base, head);
  if (differences.length === 0) {
    return '## Tool permission review\n\nNo permission, origin, or request-budget change.\n';
  }
  const rows = differences.map(
    (difference) =>
      `| \`${difference.pointer}\` | ${renderValue(difference.base, canonicalJson)} | ${renderValue(difference.head, canonicalJson)} |`,
  );
  return [
    '## Tool permission review',
    '',
    'Every row is a machine-derived leaf change in the reviewed permission/origin/request-budget projection.',
    '',
    '| Field | Base | Proposed |',
    '| --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const runtime = require('@klura/runtime/consumer');
  const base = parseReviewSnapshot(
    runtime.parseStrictJson(fs.readFileSync(options.base), 'base review', 16 * 1024 * 1024, 32),
    'base review',
  );
  const head = parseReviewSnapshot(
    runtime.parseStrictJson(fs.readFileSync(options.head), 'head review', 16 * 1024 * 1024, 32),
    'head review',
  );
  const markdown = renderReviewDiff(base, head, runtime.canonicalJson);
  if (options.output === null) {
    process.stdout.write(markdown);
    return;
  }
  fs.mkdirSync(path.dirname(options.output), { recursive: true, mode: 0o700 });
  fs.writeFileSync(options.output, markdown, { mode: 0o600 });
}

if (require.main === module) main();

module.exports = { diffValues, parseReviewSnapshot, renderReviewDiff };
