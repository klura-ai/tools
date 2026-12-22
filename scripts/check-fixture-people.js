#!/usr/bin/env node
'use strict';

// Fixtures are published. This check stops one that names a private person:
// a reviewer, commenter, poster or account holder. Such values are replaced
// with placeholders, the same way in the recorded response and the expected
// result. A field that is meant to name people, such as a paper's authors,
// is listed in fixture-people.json with the reason.

const fs = require('node:fs');
const path = require('node:path');

const PERSON_KEY =
  /(^|_)(authors?|user|users|username|login|reviewer|member|commenter|poster|submitter|nickname|handle|byline|maintainers?|owner|creator|inventors?|applicant|avatar|officers?)(_(id|ids|name|names|login|url|email|path|short|steam_id|username|display_name))?$|^(first|last|fore|given|family)_?name$|^(firstName|lastName|userName|profile_image|account_id)$/;
const PERSON_PARENT =
  /^(authors?|user|users|owner|owners|reviewer|member|members|maintainers?|creator|creators|commenter|poster|officers?|inventors?)$/;
const PERSON_CHILD =
  /^(id|name|display_name|login|username|email|url|link|slug|user_id|account_id)$/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/g;
const GRAVATAR = /gravatar\.com\/avatar\/([0-9a-f]{32,64})/g;

/** True when a value is one of the stand-ins the scrubbing writes. */
function isPlaceholder(value) {
  const text = String(value);
  if (text === '' || text === 'A Google user') return true;
  if (/^member ?\d+$/i.test(text)) return true;
  if (/^[1-9]0{3,}\d*$/.test(text)) return true;
  if (/^(person|maintainer)@example\.com$/.test(text)) return true;
  if (/^(https?:\/\/[^/]+)?\/[^ ]*$/.test(text)) {
    return /(^|[/=])member\d+([/?.]|$)|\/[0x]{4,}\d*([./?]|$)|\/[1-9]0{3,}\d*([/?]|$)/i.test(text);
  }
  return false;
}

/** Every value in one fixture's expected result that names a person. */
function peopleIn(expected, capability) {
  const found = [];
  const visit = (value, key, parent) => {
    if (Array.isArray(value)) return value.forEach((item) => visit(item, key, parent));
    if (value && typeof value === 'object') {
      return Object.entries(value).forEach(([child, item]) => visit(item, child, key));
    }
    if (typeof value !== 'string' && typeof value !== 'number') return;
    const text = String(value);
    const field = `${capability}.${parent && PERSON_PARENT.test(parent) ? `${parent}.` : ''}${key}`;
    const personField =
      key !== null &&
      (PERSON_KEY.test(key) ||
        (key === 'uid' && typeof value === 'number') ||
        (parent && PERSON_PARENT.test(parent) && PERSON_CHILD.test(key)));
    if (personField && !isPlaceholder(text)) found.push({ field, kind: 'name or account' });
    for (const email of text.match(EMAIL) ?? []) {
      if (!/@example\.com$/.test(email) && !/\.(png|jpe?g|gif|svg|webp|js|css)$/i.test(email)) {
        found.push({ field, kind: 'e-mail address' });
      }
    }
    for (const [, hash] of text.matchAll(GRAVATAR)) {
      if (!/^0+\d{0,3}$/.test(hash)) found.push({ field, kind: 'avatar derived from an e-mail' });
    }
  };
  visit(expected, null, null);
  return found;
}

/** Fields with people in them that fixture-people.json does not allow. */
function unexpectedPeople(toolsDirectory, allowed) {
  const problems = new Map();
  for (const packageId of fs.readdirSync(toolsDirectory).sort()) {
    const fixtures = path.join(toolsDirectory, packageId, 'fixtures');
    if (!fs.existsSync(fixtures)) continue;
    const allowedFields = new Set(Object.keys(allowed[packageId] ?? {}));
    for (const file of fs.readdirSync(fixtures).sort()) {
      const fixture = JSON.parse(fs.readFileSync(path.join(fixtures, file), 'utf8'));
      for (const { field, kind } of peopleIn(fixture.expected, fixture.capability)) {
        if (allowedFields.has(field)) continue;
        problems.set(`${packageId} ${field}`, { packageId, field, kind, file });
      }
    }
  }
  return [...problems.values()];
}

function main() {
  const root = path.join(__dirname, '..');
  const allowed = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture-people.json'), 'utf8'));
  const problems = unexpectedPeople(path.join(root, 'tools'), allowed);
  if (problems.length === 0) {
    console.log('No fixture names a private person.');
    return;
  }
  // The values themselves are left out: this text ends up in a public log.
  for (const { packageId, field, kind, file } of problems) {
    console.error(`${packageId}: ${field} holds a ${kind} (${file})`);
  }
  console.error(
    `\n${problems.length} field(s). Replace the values with placeholders, or list the field in scripts/fixture-people.json with the reason it may name people.`,
  );
  process.exitCode = 1;
}

if (require.main === module) main();

module.exports = { isPlaceholder, peopleIn, unexpectedPeople };
