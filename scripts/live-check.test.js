'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  plannedCalls,
  failureOf,
  markBlocked,
  summary,
  pageSigns,
  probeFailures,
  probeSummary,
  reportIssues,
  unreadableOutput,
} = require('./live-check.js');

test('every public capability in the catalog has a fixture input to call it with', () => {
  const packages = plannedCalls();
  assert.ok(packages.length >= 27);
  const missing = packages.flatMap(({ packageId, calls }) =>
    calls.filter((call) => call.input === undefined).map((call) => `${packageId}.${call.capability}`),
  );
  assert.deepEqual(missing, []);
  const github = packages.find(({ packageId }) => packageId === 'github');
  assert.ok(github.calls.some((call) => call.capability === 'get_repository'));
});

test('only a success outcome passes', () => {
  const outcome = { kind: 'outcome', outcome_class: 'success', data: {} };
  assert.equal(failureOf({ kind: 'call', result: outcome }), null);
  assert.equal(
    failureOf({ result: { kind: 'failure', code: 'request_timeout', reason: 'deadline expired' } }),
    'request_timeout: deadline expired',
  );
  assert.equal(failureOf({ result: { kind: 'outcome', outcome_class: 'domain_error' } }), 'outcome');
  assert.equal(failureOf({ kind: 'cli_failure', reason: 'boom' }), 'cli_failure: boom');
});

const rows = [
  { packageId: 'alpha', capability: 'search', failure: null, attempts: 1 },
  { packageId: 'alpha', capability: 'get', failure: 'request_blocked: outside policy', attempts: 2 },
  { packageId: 'beta', capability: 'search', failure: null, attempts: 2 },
  { packageId: 'gamma', capability: 'search', failure: null, attempts: 1 },
];

test('the summary counts capabilities and packages and names what failed', () => {
  const text = summary(rows);
  assert.match(text, /3 of 4 capabilities answered; 2 of 3 packages are fully working\./);
  assert.match(text, /Passed on the second attempt: `beta\.search`\./);
  assert.match(text, /\| `alpha\.get` \| request_blocked: outside policy \|/);
});

test('issues open for a newly failing package, continue while it fails and close when it works', () => {
  const calls = [];
  const open = [
    { number: 4, title: 'Live check failing: beta' },
    { number: 5, title: 'Live check failing: delta' },
    { number: 6, title: 'Static registry release failed' },
  ];
  const run = (args) => {
    calls.push(args);
    return args[1] === 'list' ? JSON.stringify(open) : '';
  };
  assert.deepEqual(reportIssues(rows, run), ['opened alpha', 'closed #4 beta']);
  assert.deepEqual(calls[1].slice(0, 4), ['issue', 'create', '--title', 'Live check failing: alpha']);
  assert.deepEqual(calls[2].slice(0, 3), ['issue', 'close', '4']);
  // delta was not checked in this run, so its issue is left alone.
  assert.equal(calls.length, 3);

  const again = [];
  const stillOpen = (args) => {
    again.push(args);
    return args[1] === 'list' ? JSON.stringify([{ number: 9, title: 'Live check failing: alpha' }]) : '';
  };
  assert.deepEqual(reportIssues(rows, stillOpen), ['commented #9 alpha']);
});

test('output that is not a JSON answer is described by size and never quoted', () => {
  assert.equal(unreadableOutput(''), 'no output');
  const described = unreadableOutput('{"reviews":[{"author":"Someone Real"');
  assert.equal(described, 'no JSON answer in 36 bytes of output');
  assert.ok(!described.includes('Someone'));
});

test('a protection page is named by its signs and an ordinary page has none', () => {
  assert.deepEqual(pageSigns({ headers: { 'cf-mitigated': 'challenge' }, title: 'Just a moment...' }), [
    'cloudflare challenge',
  ]);
  assert.deepEqual(pageSigns({ html: '<script src="https://geo.captcha-delivery.com/x.js"></script>' }), [
    'datadome',
    'captcha',
  ]);
  assert.deepEqual(pageSigns({ headers: { server: 'AkamaiGHost' }, title: 'Access Denied' }), ['akamai denial']);
  assert.deepEqual(pageSigns({ headers: { server: 'nginx' }, title: 'Jobs', html: '<main>listings</main>' }), []);
});

test('only the origins behind failing capabilities are probed, each once', async () => {
  const checked = [
    { packageId: 'alpha', capability: 'get', failure: 'transport_failure', origins: ['https://a.example'] },
    { packageId: 'alpha', capability: 'list', failure: 'transport_failure', origins: ['https://a.example'] },
    { packageId: 'beta', capability: 'get', failure: null, origins: ['https://b.example'] },
  ];
  const asked = [];
  const probes = await probeFailures(
    checked,
    async (origins) => {
      asked.push(...origins);
      return new Map([['https://a.example', { status: 403, host: 'a.example', textChars: 120, signs: ['datadome'] }]]);
    },
    async () => '403',
  );
  assert.deepEqual(asked, ['https://a.example']);
  const text = probeSummary(probes);
  assert.match(text, /https:\/\/a\.example: in the browser status 403, ended at a\.example, 120 characters of text, signs: datadome; without a browser status 403/);
  assert.equal(probeSummary(await probeFailures([checked[2]])), '');
});

test('an issue for a failing package says what the runner got from its site', () => {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    return args[1] === 'list' ? '[]' : '';
  };
  reportIssues(
    [{ packageId: 'alpha', capability: 'get', failure: 'transport_failure', origins: ['https://a.example'] }],
    run,
    [{ origin: 'https://a.example', plain: '200', browser: { status: 200, host: 'a.example', textChars: 9000, signs: [] } }],
  );
  const body = calls.find((args) => args[1] === 'create').at(-1);
  assert.match(body, /in the browser status 200, ended at a\.example, 9000 characters of text, no protection signs/);
});

const refusal = (origin, status = 403, signs = []) => ({
  origin,
  plain: '403',
  browser: { status, host: new URL(origin).host, textChars: 48, signs },
});

test('a failure is blocked only when the site refuses the runner and nothing else got through', () => {
  const failed = (packageId, capability, ...origins) => ({ packageId, capability, failure: 'transport_failure', attempts: 2, origins });
  const marked = markBlocked(
    [
      failed('refused', 'get', 'https://refused.example'),
      failed('challenged', 'get', 'https://challenged.example'),
      failed('open', 'get', 'https://open.example'),
      failed('partly', 'get', 'https://partly.example'),
      { ...failed('partly', 'list', 'https://partly.example'), failure: null },
      failed('two', 'get', 'https://refused.example', 'https://open.example'),
      { packageId: 'uninstalled', capability: 'get', failure: 'install: failed', attempts: 1 },
      failed('unprobed', 'get', 'https://unprobed.example'),
    ],
    [
      refusal('https://refused.example'),
      refusal('https://challenged.example', 200, ['cloudflare challenge']),
      refusal('https://open.example', 200, ['captcha']),
      refusal('https://partly.example'),
      { origin: 'https://unprobed.example', plain: '403', browser: { error: 'TimeoutError' } },
    ],
  );
  assert.deepEqual(marked.filter((row) => row.blocked).map((row) => row.packageId), ['refused', 'challenged']);
});

test('a blocked package is named as not checked and its issue is left alone', () => {
  const marked = [
    { packageId: 'alpha', capability: 'get', failure: 'transport_failure', attempts: 2, blocked: true },
    { packageId: 'beta', capability: 'get', failure: 'transport_failure', attempts: 2, blocked: true },
    { packageId: 'gamma', capability: 'get', failure: null, attempts: 1 },
  ];
  const text = summary(marked);
  assert.match(text, /1 of 3 capabilities answered; 1 of 3 packages are fully working\./);
  assert.match(text, /Not checked, because the site refuses this runner: `alpha\.get`, `beta\.get`\./);
  assert.doesNotMatch(text, /\| Failure \|/);
  const calls = [];
  const run = (args) => {
    calls.push(args);
    return args[1] === 'list' ? JSON.stringify([{ number: 4, title: 'Live check failing: alpha' }]) : '';
  };
  assert.deepEqual(reportIssues(marked, run), []);
  assert.equal(calls.length, 1);
});
