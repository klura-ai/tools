#!/usr/bin/env node
'use strict';

const { createPrivateKey, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { verifyToolFixtures } = require('./verify-tool-fixtures');

const ROOT = path.resolve(__dirname, '..');

function parseArguments(argv) {
  const options = { allowEmpty: false, unsigned: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--unsigned') {
      if (options.unsigned) throw new Error('duplicate --unsigned');
      options.unsigned = true;
      continue;
    }
    if (argument === '--allow-empty') {
      if (options.allowEmpty) throw new Error('duplicate --allow-empty');
      options.allowEmpty = true;
      continue;
    }
    if (argument === '--registry-origin' || argument === '--output' || argument === '--source-root') {
      if (options[argument] !== undefined) throw new Error(`duplicate ${argument}`);
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value`);
      options[argument] = value;
      index += 1;
      continue;
    }
    if (argument === '--help') {
      process.stdout.write(
        'usage: build-static-registry.js --registry-origin <https-origin> --output <directory> [--source-root <directory>] [--allow-empty] [--unsigned]\n',
      );
      process.exit(0);
    }
    throw new Error(`unknown argument ${argument}`);
  }
  if (!options['--registry-origin'] || !options['--output']) {
    throw new Error('--registry-origin and --output are required');
  }
  return {
    registryOrigin: options['--registry-origin'],
    output: path.resolve(ROOT, options['--output']),
    sourceRoot: path.resolve(ROOT, options['--source-root'] ?? 'tools'),
    allowEmpty: options.allowEmpty,
    unsigned: options.unsigned,
  };
}

function parseExactRecord(value, field, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field} must be an object`);
  }
  const record = value;
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) throw new Error(`${field}.${key} is not allowed`);
  }
  for (const key of keys) {
    if (!Object.hasOwn(record, key)) throw new Error(`${field}.${key} is required`);
  }
  return record;
}

function readStrictJson(file, field, parseStrictJson, maximumDepth = 12) {
  const stats = fs.lstatSync(file);
  if (!stats.isFile() || stats.isSymbolicLink()) throw new Error(`${field} must be a regular file`);
  return parseStrictJson(fs.readFileSync(file), field, 8 * 1024 * 1024, maximumDepth);
}

function sourceFile(packageDirectory, relativePath) {
  if (
    typeof relativePath !== 'string' ||
    relativePath.length === 0 ||
    path.isAbsolute(relativePath) ||
    relativePath.includes('\\')
  ) {
    throw new Error('release source must be a non-empty relative POSIX path');
  }
  const resolved = path.resolve(packageDirectory, relativePath);
  const relative = path.relative(packageDirectory, resolved);
  if (relative.length === 0 || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('release source must remain inside its package directory');
  }
  return resolved;
}

function releaseSourceVersion(relativePath) {
  if (relativePath === 'package.source.json') return null;
  const match = /^releases\/([^/]+)\/package\.source\.json$/.exec(relativePath);
  if (!match) {
    throw new Error(
      'release source must be package.source.json or releases/<version>/package.source.json',
    );
  }
  return match[1];
}

async function readReleaseInputs(runtime, compileRegistryReleaseEntry) {
  let packageDirectories;
  try {
    packageDirectories = fs.readdirSync(currentOptions.sourceRoot, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }
  const packages = [];
  for (const entry of packageDirectories.sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const packageDirectory = path.join(currentOptions.sourceRoot, entry.name);
    const manifest = parseExactRecord(
      readStrictJson(
        path.join(packageDirectory, 'registry.json'),
        `tools/${entry.name}/registry.json`,
        runtime.parseStrictJson,
      ),
      `tools/${entry.name}/registry.json`,
      ['registry_catalog_schema_version', 'display_name', 'description', 'domains', 'tags', 'stable_version', 'releases'],
    );
    if (manifest.registry_catalog_schema_version !== 1) {
      throw new Error(`tools/${entry.name}/registry.json.registry_catalog_schema_version must be 1`);
    }
    if (!Array.isArray(manifest.releases) || manifest.releases.length === 0) {
      throw new Error(`tools/${entry.name}/registry.json.releases must contain at least one release`);
    }
    const compiledEntries = manifest.releases.map((release, index) => {
      const releaseRecord = parseExactRecord(
        release,
        `tools/${entry.name}/registry.json.releases[${index}]`,
        ['source', 'state', 'runtime_range'],
      );
      const pathVersion = releaseSourceVersion(releaseRecord.source);
      const compiled = compileRegistryReleaseEntry({
        registry_origin: currentOptions.registryOrigin,
        package_source: readStrictJson(
          sourceFile(packageDirectory, releaseRecord.source),
          `tools/${entry.name}/${releaseRecord.source}`,
          runtime.parseStrictJson,
          runtime.PUBLIC_CONTRACT_LIMITS.maxPackageDepth,
        ),
        catalog: {
          display_name: manifest.display_name,
          description: manifest.description,
          domains: manifest.domains,
          tags: manifest.tags,
          state: releaseRecord.state,
          runtime_range: releaseRecord.runtime_range,
        },
      });
      if (pathVersion !== null && pathVersion !== compiled.package.package.version) {
        throw new Error(
          `tools/${entry.name}/${releaseRecord.source} must contain version ${pathVersion}`,
        );
      }
      if (
        releaseRecord.source === 'package.source.json' &&
        compiled.package.package.version !== manifest.stable_version
      ) {
        throw new Error(
          `tools/${entry.name}/package.source.json must contain stable_version ${manifest.stable_version}`,
        );
      }
      return compiled;
    });
    for (const compiled of compiledEntries) {
      if (compiled.package.package.package_id !== entry.name) {
        throw new Error(
          `tools/${entry.name} must match package_id ${compiled.package.package.package_id}`,
        );
      }
    }
    await verifyToolFixtures({ packageDirectory, entries: compiledEntries, runtime });
    packages.push({ stable_version: manifest.stable_version, entries: compiledEntries });
  }
  return packages;
}

function writeStaticDeployment(output, indexText, artifacts, host) {
  if (fs.existsSync(output)) throw new Error(`output directory already exists: ${output}`);
  const staging = `${output}.tmp-${randomUUID()}`;
  try {
    const packagesDirectory = path.join(staging, 'v1', 'packages');
    fs.mkdirSync(packagesDirectory, { recursive: true, mode: 0o700 });
    for (const [digest, bytes] of artifacts) {
      fs.writeFileSync(path.join(packagesDirectory, `${digest}.json`), bytes, { mode: 0o600 });
    }
    fs.writeFileSync(path.join(staging, 'v1', 'index.signed.json'), `${indexText}\n`, {
      mode: 0o600,
    });
    fs.writeFileSync(path.join(staging, 'CNAME'), `${host}\n`, { mode: 0o600 });
    fs.renameSync(staging, output);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

let currentOptions;

async function main() {
  currentOptions = parseArguments(process.argv.slice(2));
  const runtime = require('@klura/runtime/consumer');
  const {
    compileStaticRegistryIndex,
    signStaticRegistryIndex,
  } = require('@klura/runtime/factory-compiler');
  const registryOrigin = new URL(currentOptions.registryOrigin);
  if (registryOrigin.protocol !== 'https:' || registryOrigin.pathname !== '/' || registryOrigin.search) {
    throw new Error('--registry-origin must be a canonical HTTPS origin');
  }
  const packages = await readReleaseInputs(
    runtime,
    require('@klura/runtime/factory-compiler').compileRegistryReleaseEntry,
  );
  if (packages.length === 0 && !currentOptions.allowEmpty) {
    throw new Error('tools/ must contain at least one package directory');
  }
  const now = new Date();
  const generatedAt = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const expiresAt = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z');
  const index = compileStaticRegistryIndex({
    generated_at: generatedAt,
    expires_at: expiresAt,
    packages,
  });
  const deployed = currentOptions.unsigned
    ? { payload: index }
    : signStaticRegistryIndex(
        index,
        createPrivateKey(process.env.KLURA_REGISTRY_SIGNING_KEY ?? ''),
      );
  const artifacts = new Map();
  for (const packageInput of packages) {
    for (const entry of packageInput.entries) {
      artifacts.set(entry.registry_version.package_digest, entry.package.bytes);
    }
  }
  writeStaticDeployment(
    currentOptions.output,
    runtime.canonicalJson(deployed),
    artifacts,
    registryOrigin.hostname,
  );
}

if (require.main === module) {
  main().catch((error) => {
    process.nextTick(() => {
      throw error;
    });
  });
}

module.exports = { parseArguments, releaseSourceVersion };
