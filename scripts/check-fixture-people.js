#!/usr/bin/env node
'use strict';

// Fixtures are published. This check stops one that names a private person:
// a reviewer, commenter, poster or account holder. Such values are replaced
// with placeholders, the same way in the recorded response and the expected
// result. A field that is meant to name people, such as a paper's authors,
// is listed in fixture-people.json with the reason.
//
// A package can also say it itself: a field its output schema marks
// `privacy: "personal"` must hold a placeholder in every fixture of that
// version, and one marked `privacy: "withheld"` must not appear at all.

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

/** The success schemas of one package source, by capability. */
function outputSchemas(sourceFile) {
  if (!fs.existsSync(sourceFile)) return null;
  const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8')).package;
  const schemas = {};
  for (const [capability, definition] of Object.entries(source.capabilities)) {
    schemas[capability] = definition.outcomes
      .filter((outcome) => outcome.class === 'success' && outcome.output_schema)
      .map((outcome) => outcome.output_schema);
  }
  return { version: source.version, schemas };
}

/** Values a schema marks personal that are not placeholders, and withheld values that are there. */
function markedIn(value, schema, field, found = []) {
  if (value === null || value === undefined || !schema) return found;
  if (schema.privacy === 'withheld') {
    found.push({ field, kind: 'value the schema marks withheld' });
    return found;
  }
  if (schema.privacy === 'personal') {
    const leaves = [];
    const collect = (item) => {
      if (Array.isArray(item)) item.forEach(collect);
      else if (item && typeof item === 'object') Object.values(item).forEach(collect);
      else if (typeof item === 'string' || typeof item === 'number') leaves.push(item);
    };
    collect(value);
    if (leaves.some((leaf) => !isPlaceholder(leaf))) {
      found.push({ field, kind: 'value the schema marks personal' });
    }
    return found;
  }
  if (schema.type === 'array' && Array.isArray(value)) {
    for (const item of value) markedIn(item, schema.items, field, found);
  } else if (schema.type === 'object' && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, item] of Object.entries(value)) {
      const declared = schema.properties?.[key] ?? (schema.additionalProperties || null);
      markedIn(item, declared, `${field}.${key}`, found);
    }
  }
  return found;
}

/** Fields with people in them that fixture-people.json does not allow. */
function unexpectedPeople(toolsDirectory, allowed) {
  const problems = new Map();
  for (const packageId of fs.readdirSync(toolsDirectory).sort()) {
    const fixtures = path.join(toolsDirectory, packageId, 'fixtures');
    if (!fs.existsSync(fixtures)) continue;
    const allowedFields = new Set(Object.keys(allowed[packageId] ?? {}));
    const current = outputSchemas(path.join(toolsDirectory, packageId, 'package.source.json'));
    for (const file of fs.readdirSync(fixtures).sort()) {
      const fixture = JSON.parse(fs.readFileSync(path.join(fixtures, file), 'utf8'));
      for (const { field, kind } of peopleIn(fixture.expected, fixture.capability)) {
        if (allowedFields.has(field)) continue;
        problems.set(`${packageId} ${field}`, { packageId, field, kind, file });
      }
      // What the package says about its own fields cannot be excused by the list.
      if (current === null || fixture.version !== current.version) continue;
      const data = fixture.expected?.result?.data;
      for (const schema of current.schemas[fixture.capability] ?? []) {
        for (const { field, kind } of markedIn(data, schema, fixture.capability)) {
          problems.set(`${packageId} ${field} ${kind}`, { packageId, field, kind, file });
        }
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

module.exports = { isPlaceholder, markedIn, peopleIn, unexpectedPeople };
