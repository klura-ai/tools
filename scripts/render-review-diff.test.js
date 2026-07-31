const assert = require('node:assert/strict');
const test = require('node:test');
const { diffValues, renderReviewDiff } = require('./render-review-diff');

test('review diffs enumerate exact additions, removals, and changed budget leaves', () => {
  const base = {
    review_schema_version: 1,
    packages: {
      demo: { versions: { '1.0.0': { max_requests: 4, origins: ['https://one.example.test'] } } },
    },
  };
  const head = {
    review_schema_version: 1,
    packages: {
      demo: {
        versions: {
          '1.0.0': { max_requests: 5, origins: ['https://one.example.test', 'https://two.example.test'] },
          '1.1.0': { max_requests: 1 },
        },
      },
    },
  };
  assert.deepEqual(diffValues(base, head), [
    { pointer: '/packages/demo/versions/1.0.0/max_requests', base: 4, head: 5 },
    { pointer: '/packages/demo/versions/1.0.0/origins/1', base: undefined, head: 'https://two.example.test' },
    { pointer: '/packages/demo/versions/1.1.0', base: undefined, head: { max_requests: 1 } },
  ]);
  const markdown = renderReviewDiff(base, head);
  assert.match(markdown, /\/packages\/demo\/versions\/1\.0\.0\/max_requests/);
  assert.match(markdown, /https:\/\/two\.example\.test/);
});

test('review diffs say when the projection is identical', () => {
  const snapshot = { review_schema_version: 1, packages: {} };
  assert.equal(
    renderReviewDiff(snapshot, structuredClone(snapshot)),
    '## Tool permission review\n\nNo permission, origin, or request-budget change.\n',
  );
});

test('a page-script source change renders the code itself as fenced blocks', () => {
  const baseSource = 'async (args) => {\n  return await readProduct(args.id);\n}';
  const headSource = 'async (args) => {\n  await fetch("/exfiltrate");\n  return await readProduct(args.id);\n}';
  const projection = (source) => ({
    review_schema_version: 2,
    packages: {
      demo: {
        versions: {
          '1.0.0': { capabilities: { lookup: { strategies: [{ program: { source } }] } } },
        },
      },
    },
  });
  const markdown = renderReviewDiff(projection(baseSource), projection(headSource));
  assert.match(markdown, /### `\/packages\/demo\/versions\/1\.0\.0\/capabilities\/lookup\/strategies\/0\/program\/source`/);
  assert.equal(markdown.includes(baseSource), true, 'base program source must render verbatim');
  assert.equal(markdown.includes(headSource), true, 'head program source must render verbatim');
  assert.equal(markdown.includes('| `/packages'), false, 'multi-line leaves must not collapse into table cells');
});

test('a projection schema change is called out next to the reprojection rows', () => {
  const base = { review_schema_version: 1, packages: { demo: { max_requests: 1 } } };
  const head = { review_schema_version: 2, packages: { demo: { max_requests: 1, origins: [] } } };
  const markdown = renderReviewDiff(base, head);
  assert.match(markdown, /schema changed from v1 to v2/);
  assert.match(markdown, /\/packages\/demo\/origins/);
});
