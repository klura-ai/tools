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
  const currentVersion = require('@klura/runtime/consumer').REVIEW_PROJECTION_SCHEMA_VERSION;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field} must be an object`);
  }
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== 'packages' || keys[1] !== 'review_schema_version') {
    throw new Error(`${field} must contain only review_schema_version and packages`);
  }
  const version = value.review_schema_version;
  if (!Number.isSafeInteger(version) || version < 1 || version > currentVersion) {
    throw new Error(`${field}.review_schema_version must be an integer from 1 to ${currentVersion}`);
  }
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

function isMultilineString(value) {
  return typeof value === 'string' && value.includes('\n');
}

function fencedBlock(value) {
  if (value === undefined) return '_absent_';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const longestFence = [...text.matchAll(/`+/g)].reduce(
    (longest, match) => Math.max(longest, match[0].length),
    0,
  );
  const fence = '`'.repeat(Math.max(3, longestFence + 1));
  return [fence, text, fence].join('\n');
}

function renderMultilineDifference(difference) {
  return [
    `### \`${difference.pointer}\``,
    '',
    'Base:',
    '',
    fencedBlock(difference.base),
    '',
    'Proposed:',
    '',
    fencedBlock(difference.head),
  ].join('\n');
}

function renderReviewDiff(base, head, canonicalJson = JSON.stringify) {
  const differences = diffValues(base, head);
  const schemaNote =
    base.review_schema_version === head.review_schema_version
      ? []
      : [
          `The review projection schema changed from v${base.review_schema_version} to ` +
            `v${head.review_schema_version}; rows reflect the reprojection as well as any real contract change.`,
          '',
        ];
  if (differences.length === 0) {
    return '## Tool permission review\n\nNo permission, origin, or request-budget change.\n';
  }
  // Multi-line string leaves (page-script program source) render as fenced
  // blocks so reviewers read the code itself, not one escaped table cell.
  const scalarDifferences = differences.filter(
    (difference) => !isMultilineString(difference.base) && !isMultilineString(difference.head),
  );
  const multilineDifferences = differences.filter(
    (difference) => isMultilineString(difference.base) || isMultilineString(difference.head),
  );
  const rows = scalarDifferences.map(
    (difference) =>
      `| \`${difference.pointer}\` | ${renderValue(difference.base, canonicalJson)} | ${renderValue(difference.head, canonicalJson)} |`,
  );
  const table =
    rows.length === 0 ? [] : ['| Field | Base | Proposed |', '| --- | --- | --- |', ...rows, ''];
  const blocks = multilineDifferences.flatMap((difference) => [
    renderMultilineDifference(difference),
    '',
  ]);
  return [
    '## Tool permission review',
    '',
    ...schemaNote,
    'Every entry is a machine-derived leaf change in the reviewed permission/origin/request-budget projection.',
    '',
    ...table,
    ...blocks,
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
