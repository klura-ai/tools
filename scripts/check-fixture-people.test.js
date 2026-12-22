'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  isPlaceholder,
  markedIn,
  peopleIn,
  unexpectedPeople,
} = require('./check-fixture-people.js');

test('a reviewer, an account id and an avatar are found', () => {
  const found = peopleIn(
    {
      result: {
        data: {
          reviews: [{ author: 'Someone Real', author_steam_id: '76561198000000001', text: 'ok' }],
          owner: { user_id: 4279, display_name: 'Rick' },
          avatar_url: 'https://www.gravatar.com/avatar/b69782e1d7f426ef78f61d159c466a53',
        },
      },
    },
    'list_reviews',
  );
  assert.deepEqual(found.map(({ field }) => field).sort(), [
    'list_reviews.author',
    'list_reviews.author_steam_id',
    'list_reviews.avatar_url',
    'list_reviews.avatar_url',
    'list_reviews.owner.display_name',
    'list_reviews.owner.user_id',
  ]);
});

test('an e-mail address is found in any field', () => {
  const found = peopleIn({ result: { data: { notes: 'write to jane@corp.io' } } }, 'get_page');
  assert.deepEqual(found, [{ field: 'get_page.notes', kind: 'e-mail address' }]);
});

test('placeholders and ordinary fields pass', () => {
  const found = peopleIn(
    {
      result: {
        data: {
          reviews: [{ author: 'Member 3', author_id: '100000000000000000002', rating: 4 }],
          owner: { user_id: 9000012, link: 'https://stackoverflow.com/users/9000012/member12' },
          contact: 'person@example.com',
          member_count: 176,
          display_name: 'Eiffel Tower, Paris',
          avatar_url: 'https://www.gravatar.com/avatar/00000000000000000000000000000000',
        },
      },
    },
    'list_reviews',
  );
  assert.deepEqual(found, []);
  assert.ok(!isPlaceholder('Brianna'));
  assert.ok(!isPlaceholder(22656));
});

test('a listed field may name people, and nothing else in the package may', () => {
  const tools = fs.mkdtempSync(path.join(os.tmpdir(), 'fixture-people-'));
  fs.mkdirSync(path.join(tools, 'papers', 'fixtures'), { recursive: true });
  fs.writeFileSync(
    path.join(tools, 'papers', 'fixtures', 'one.call.json'),
    JSON.stringify({
      capability: 'get_paper',
      expected: { result: { data: { authors: ['A. Writer'], submitter: 'someone' } } },
    }),
  );
  const problems = unexpectedPeople(tools, { papers: { 'get_paper.authors': 'Published.' } });
  assert.deepEqual(
    problems.map(({ packageId, field }) => `${packageId} ${field}`),
    ['papers get_paper.submitter'],
  );
  fs.rmSync(tools, { recursive: true });
});

test('every published fixture passes with the listed fields', () => {
  const allowed = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture-people.json'), 'utf8'));
  assert.deepEqual(unexpectedPeople(path.join(__dirname, '..', 'tools'), allowed), []);
});

test('a field the schema marks personal must hold a placeholder, and a withheld one must be absent', () => {
  const schema = {
    type: 'object',
    properties: {
      reviews: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            written_by: { type: 'string', privacy: 'personal' },
            account: { type: 'string', privacy: 'withheld' },
            rating: { type: 'number' },
          },
        },
      },
    },
  };
  const clean = {
    reviews: [
      { written_by: 'Member 1', rating: 4 },
      { written_by: null, rating: 2 },
    ],
  };
  assert.deepEqual(markedIn(clean, schema, 'list_reviews'), []);
  const dirty = { reviews: [{ written_by: 'Someone Real', account: '10273', rating: 4 }] };
  assert.deepEqual(markedIn(dirty, schema, 'list_reviews'), [
    { field: 'list_reviews.reviews.written_by', kind: 'value the schema marks personal' },
    { field: 'list_reviews.reviews.account', kind: 'value the schema marks withheld' },
  ]);
});
