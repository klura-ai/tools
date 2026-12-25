'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { answerProblems, casesProblems, fingerprint, repositoryProblems, untriedInputs, withoutEchoes } = require('./live-cases.js');
const { casesFromListing } = require('./check-new-inputs.js');
const { assertAllowedToolPaths } = require('./check-pr-paths.js');

const success = (data) => ({ kind: 'outcome', outcome_id: 'ok', outcome_class: 'success', data });
const answer = (input, data, one = {}) => ({ input, one, result: success(data) });
const source = (properties = { town: {} }) => ({
  package: { version: '1.0.0', capabilities: { find: { visibility: 'public', input_schema: { properties } } } },
});
const cases = (...list) => ({ capabilities: { find: { cases: list } } });

test('different answers with the expected content pass', () => {
  assert.deepEqual(
    answerProblems({}, [
      answer({ town: 'Umeå' }, [{ name: 'Umeå' }], { expect: 'umeå' }),
      answer({ town: 'Malmö' }, [{ name: 'Svågertorp, Malmö' }], { expect: 'malmö' }),
    ]),
    [],
  );
});

test('an ignored input is found, also when the answer repeats the input', () => {
  const problems = answerProblems({}, [
    answer({ country: 'SE' }, { country: 'SE', rows: ['same'] }),
    answer({ country: 'BR' }, { country: 'BR', rows: ['same'] }),
  ]);
  assert.deepEqual(problems, ['{"country":"SE"} and {"country":"BR"}: the same answer']);
  assert.deepEqual(withoutEchoes({ pageSize: 5, page: 2, rows: [] }, { page_size: 5, page: 1 }), { page: 2, rows: [] });
});

test('an echoed input does not count as the expected content', () => {
  const problems = answerProblems({}, [answer({ artist: 'Steen' }, { artist: 'Steen', total: 3 }, { expect: 'steen' })]);
  assert.deepEqual(problems, ['{"artist":"Steen"}: the answer does not contain "steen"']);
});

test('empty answers, failures and missing domain errors are found', () => {
  const input = { id: 'x' };
  assert.match(answerProblems({}, [answer(input, { title: '', files: [], total: 0 })])[0], /the answer is empty/);
  assert.match(answerProblems({}, [{ input, one: {}, result: { kind: 'failure', code: 'request_blocked' } }])[0], /failed with request_blocked/);
  const missing = { input, one: { outcome: 'item_not_found' } };
  assert.match(answerProblems({}, [{ ...missing, result: success({}) }])[0], /expected item_not_found, got ok/);
  const right = { kind: 'outcome', outcome_id: 'item_not_found', outcome_class: 'domain_error', data: null };
  assert.deepEqual(answerProblems({}, [{ ...missing, result: right }]), []);
});

test('a field that is 0 or empty in every answer is found unless a reason is given', () => {
  const rows = (start) => [1, 2].map((n) => ({ id: start + n, price: 0, label: '', sale: null }));
  const answers = [answer({ q: 'a' }, rows(0)), answer({ q: 'b' }, rows(10))];
  assert.deepEqual(answerProblems({}, answers), ['/*/price is 0 in every answer', '/*/label is an empty text in every answer']);
  assert.deepEqual(answerProblems({ always_empty: { '/*/price': 'free catalogue', '/*/label': 'unused' } }, answers), []);
});

test('problems never repeat what the site answered', () => {
  const text = answerProblems({}, [answer({ q: 'a' }, [{ name: 'Private Person' }], { expect: 'zzz' })]).join();
  assert.doesNotMatch(text, /Private/);
});

test('cases must cover each capability with two inputs it has', () => {
  assert.deepEqual(casesProblems(source(), cases({ input: { town: 'a' } }, { input: { town: 'b' }, expect: 'b' })), []);
  assert.match(casesProblems(source(), { capabilities: {} })[0], /find: no cases/);
  assert.match(casesProblems(source(), cases({ input: {} }))[0], /needs two inputs/);
  assert.match(casesProblems(source(), cases({ input: {} }, { input: {}, outcome: 'gone' }))[0], /needs two inputs/);
  assert.deepEqual(casesProblems(source({}), cases({ input: {} })), []);
  assert.match(casesProblems(source(), cases({ input: { city: 'a' } }, { input: {} }))[0], /no input city/);
  assert.match(casesProblems(source(), cases({ input: {}, expect: '.*' }, { input: {} }))[0], /matches an empty answer/);
});

test('inputs that no case changes are named', () => {
  const entry = { cases: [{ input: { q: 'a' } }, { input: { q: 'b' } }] };
  assert.deepEqual(untriedInputs({ input_schema: { properties: { q: {}, page_size: {} } } }, entry, { page_size: 5 }), ['page_size']);
});

test('cases can be made from what a listing holds now', () => {
  const listing = { jobs: [{ url: 'https://x.test/jobs/a-1?x=1', title: 'Senior Welder' }, { title: 'No link' }, { url: 'https://x.test/jobs/b-2', title: 'Cook' }] };
  const from = { take: { slug: { field: 'url', match: '([^/?#]+)(?:\\?.*)?$' } }, expect: 'title' };
  assert.deepEqual(casesFromListing(from, listing, { slug: { type: 'string' } }), [
    { input: { slug: 'a-1' }, expect: 'Senior' },
    { input: { slug: 'b-2' }, expect: 'Cook' },
  ]);
  assert.deepEqual(casesFromListing({ take: { id: 'id' }, count: 1 }, [{ id: '7' }], { id: { type: 'integer' } }), [{ input: { id: 7 } }]);
});

test('a changed package needs a record of its current source and cases', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'live-cases-test-'));
  try {
    const directory = path.join(root, 'shop');
    fs.mkdirSync(directory);
    const write = (name, value) => fs.writeFileSync(path.join(directory, name), JSON.stringify(value));
    write('registry.json', {});
    write('package.source.json', source());
    assert.deepEqual(repositoryProblems(root, new Set()), ['shop: live-cases.json is missing']);
    const own = cases({ input: { town: 'a' } }, { input: { town: 'b' } });
    write('live-cases.json', own);
    assert.deepEqual(repositoryProblems(root, new Set()), []);
    assert.deepEqual(repositoryProblems(root, new Set(['shop'])), ['shop: has not been called with new inputs']);
    write('live-cases.json', { ...own, checked: fingerprint(directory) });
    assert.deepEqual(repositoryProblems(root, new Set(['shop'])), []);
    write('package.source.json', source({ town: {}, page: {} }));
    assert.match(repositoryProblems(root, new Set(['shop']))[0], /before its latest change/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a tool pull request may change live cases but no other extra file', () => {
  assert.doesNotThrow(() => assertAllowedToolPaths(['tools/github/live-cases.json']));
  assert.throws(() => assertAllowedToolPaths(['tools/github/other.json']));
  assert.throws(() => assertAllowedToolPaths(['tools/github/fixtures/live-cases.json.js']));
  assert.throws(() => assertAllowedToolPaths(['live-cases.json']));
});
