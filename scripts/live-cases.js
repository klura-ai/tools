#!/usr/bin/env node
'use strict';

// A fixture replays one recorded answer, so it cannot show that a tool ignores
// its input or only works for the example. Every package therefore also has
// `live-cases.json`: at least two different inputs per public capability and,
// where it can be said, a text that a right answer contains.
//
// check-new-inputs.js calls the live site with them and records which source
// and cases passed. This file holds the rules and, run as a script, checks the
// files: with a base commit, a package whose source changed since then must
// have a record for exactly that source.

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CASES_FILE = 'live-cases.json';
const CASE_KEYS = new Set(['input', 'expect', 'outcome', 'from']);
const FROM_KEYS = new Set(['capability', 'input', 'take', 'expect', 'count']);
const CAPABILITY_KEYS = new Set(['cases', 'single_case', 'always_empty']);
/** Fewer values than this say nothing about a field that is always empty. */
const MINIMUM_VALUES = 4;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function publicCapabilities(source) {
  return Object.entries(source.package.capabilities).filter(([, one]) => one.visibility === 'public');
}

/** What a record vouches for: the exact source and the exact cases. */
function fingerprint(directory) {
  const { capabilities } = readJson(path.join(directory, CASES_FILE));
  return {
    source_sha256: sha256(fs.readFileSync(path.join(directory, 'package.source.json'))),
    cases_sha256: sha256(JSON.stringify(capabilities)),
  };
}

function expectation(text) {
  return new RegExp(text.replaceAll('{{today}}', new Date().toISOString().slice(0, 10)), 'iu');
}

function unknownKeys(value, allowed) {
  return Object.keys(value).filter((key) => !allowed.has(key));
}

function caseProblems(one, inputFields) {
  const problems = [];
  const unknown = unknownKeys(one, CASE_KEYS);
  if (unknown.length > 0) problems.push(`unknown key ${unknown.join(', ')}`);
  const fields = [...Object.keys(one.input ?? {}), ...Object.keys(one.from?.take ?? {})];
  const missing = fields.filter((field) => !inputFields.includes(field));
  if (missing.length > 0) problems.push(`the capability has no input ${missing.join(', ')}`);
  if (one.from) {
    const strange = unknownKeys(one.from, FROM_KEYS);
    if (strange.length > 0) problems.push(`unknown key from.${strange.join(', from.')}`);
    if (!one.from.capability || !one.from.take) problems.push('from needs capability and take');
  }
  if (one.expect !== undefined) {
    try {
      if (expectation(one.expect).test('')) problems.push(`expect "${one.expect}" matches an empty answer`);
    } catch {
      problems.push(`expect "${one.expect}" is not a regular expression`);
    }
  }
  return problems;
}

/** Everything wrong with one package's cases, without calling anything. */
function casesProblems(source, cases) {
  const capabilities = new Map(publicCapabilities(source));
  const problems = Object.keys(cases.capabilities ?? {})
    .filter((name) => !capabilities.has(name))
    .map((name) => `${name}: no such public capability`);
  for (const [name, definition] of capabilities) {
    const entry = cases.capabilities?.[name];
    if (!entry?.cases?.length) {
      problems.push(`${name}: no cases`);
      continue;
    }
    const unknown = unknownKeys(entry, CAPABILITY_KEYS);
    if (unknown.length > 0) problems.push(`${name}: unknown key ${unknown.join(', ')}`);
    const inputFields = Object.keys(definition.input_schema?.properties ?? {});
    // An expected error does not show that two inputs get two answers.
    const answers = entry.cases
      .filter((one) => !one.outcome)
      .reduce((sum, one) => sum + (one.from ? (one.from.count ?? 2) : 1), 0);
    if (inputFields.length > 0 && answers < 2 && !entry.single_case) {
      problems.push(`${name}: needs two inputs with different answers, or the reason in single_case`);
    }
    entry.cases.forEach((one, index) => {
      for (const problem of caseProblems(one, inputFields)) problems.push(`${name} case ${index + 1}: ${problem}`);
    });
  }
  return problems;
}

/** The answer without the top-level members that only repeat the input. */
function withoutEchoes(data, input) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  const plain = (key) => key.toLowerCase().replace(/[^a-z0-9]/g, '');
  const echoed = new Map(Object.entries(input).map(([key, value]) => [plain(key), String(value)]));
  return Object.fromEntries(
    Object.entries(data).filter(
      ([key, value]) => (value && typeof value === 'object') || echoed.get(plain(key)) !== String(value),
    ),
  );
}

/** Every plain value by its path, with all rows of a list under one path. */
function valuesByPath(value, at = '', found = new Map()) {
  if (Array.isArray(value)) value.forEach((item) => valuesByPath(item, `${at}/*`, found));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) valuesByPath(item, `${at}/${key}`, found);
  } else found.set(at, [...(found.get(at) ?? []), value]);
  return found;
}

const isEmpty = (value) => value === null || value === '' || value === 0 || value === false;

/**
 * What is wrong with one capability's answers. `answers` holds, per case, the
 * full input, the case itself and the call's result. The text names inputs,
 * fields and codes but never repeats what a site answered.
 */
function answerProblems(entry, answers) {
  const problems = [];
  const good = [];
  for (const { input, one, result } of answers) {
    const label = JSON.stringify(input);
    if (one.outcome) {
      if (result.outcome_id !== one.outcome) {
        problems.push(`${label}: expected ${one.outcome}, got ${result.outcome_id ?? result.code ?? result.kind}`);
      }
      continue;
    }
    if (result.kind !== 'outcome' || result.outcome_class !== 'success') {
      problems.push(`${label}: failed with ${result.outcome_id ?? result.code ?? result.kind}`);
      continue;
    }
    const data = withoutEchoes(result.data, input);
    if ([...valuesByPath(data).values()].flat().every(isEmpty)) {
      problems.push(`${label}: the answer is empty`);
      continue;
    }
    if (one.expect && !expectation(one.expect).test(JSON.stringify(data))) {
      problems.push(`${label}: the answer does not contain "${one.expect}"`);
    }
    good.push({ label, data, text: JSON.stringify(data) });
  }
  good.forEach((later, index) => {
    const same = good.slice(0, index).find((earlier) => earlier.text === later.text);
    if (same) problems.push(`${same.label} and ${later.label}: the same answer`);
  });
  const merged = new Map();
  for (const { data } of good) valuesByPath(data, '', merged);
  for (const [at, values] of merged) {
    if (values.length < MINIMUM_VALUES || entry.always_empty?.[at]) continue;
    if (values.every((value) => value === 0)) problems.push(`${at} is 0 in every answer`);
    else if (values.every((value) => value === '')) problems.push(`${at} is an empty text in every answer`);
  }
  return problems;
}

/** Inputs that no case changes, so nothing shows whether the tool uses them. */
function untriedInputs(definition, entry, fixtureInput = {}) {
  const inputs = entry.cases.map((one) => ({ ...fixtureInput, ...one.input }));
  const taken = new Set(entry.cases.flatMap((one) => Object.keys(one.from?.take ?? {})));
  return Object.keys(definition.input_schema?.properties ?? {}).filter(
    (field) => !taken.has(field) && new Set(inputs.map((input) => JSON.stringify(input[field]))).size < 2,
  );
}

/** Why a package cannot be published yet, or an empty list. */
function recordProblems(directory) {
  const { checked } = readJson(path.join(directory, CASES_FILE));
  const current = fingerprint(directory);
  if (!checked) return ['has not been called with new inputs'];
  const stale = Object.keys(current).filter((key) => checked[key] !== current[key]);
  if (stale.length === 0) return [];
  return ['was called with new inputs before its latest change'];
}

function packageDirectories(toolsRoot) {
  return fs
    .readdirSync(toolsRoot)
    .filter((name) => fs.existsSync(path.join(toolsRoot, name, 'registry.json')))
    .sort()
    .map((packageId) => ({ packageId, directory: path.join(toolsRoot, packageId) }));
}

/** Packages whose current source differs from the one at `base`. */
function changedPackages(base, root = ROOT) {
  return new Set(
    execFileSync('git', ['diff', '--name-only', `${base}...HEAD`, '--', 'tools'], { cwd: root, encoding: 'utf8' })
      .split('\n')
      .map((file) => /^tools\/([^/]+)\/package\.source\.json$/.exec(file)?.[1])
      .filter(Boolean),
  );
}

function repositoryProblems(toolsRoot, changed) {
  return packageDirectories(toolsRoot).flatMap(({ packageId, directory }) => {
    const file = path.join(directory, CASES_FILE);
    if (!fs.existsSync(file)) return [`${packageId}: ${CASES_FILE} is missing`];
    const problems = casesProblems(readJson(path.join(directory, 'package.source.json')), readJson(file));
    if (changed.has(packageId)) problems.push(...recordProblems(directory));
    return problems.map((problem) => `${packageId}: ${problem}`);
  });
}

function main([base]) {
  const changed = base ? changedPackages(base) : new Set();
  const problems = repositoryProblems(path.join(ROOT, 'tools'), changed);
  if (problems.length === 0) {
    console.log(`Every package has live cases${base ? `; ${changed.size} changed, all called with new inputs` : ''}.`);
    return;
  }
  for (const problem of problems) console.error(problem);
  console.error('\nRun `npm run check:new-inputs -- <package>` and commit the live-cases.json it updates.');
  process.exitCode = 1;
}

if (require.main === module) main(process.argv.slice(2));

module.exports = {
  CASES_FILE,
  answerProblems,
  casesProblems,
  fingerprint,
  packageDirectories,
  recordProblems,
  repositoryProblems,
  untriedInputs,
  withoutEchoes,
};
