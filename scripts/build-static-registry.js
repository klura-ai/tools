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

function readRegularFileBytes(file, field) {
  const stats = fs.lstatSync(file);
  if (!stats.isFile() || stats.isSymbolicLink()) throw new Error(`${field} must be a regular file`);
  return fs.readFileSync(file);
}

function readStrictJson(file, field, parseStrictJson, maximumDepth = 12) {
  return parseStrictJson(readRegularFileBytes(file, field), field, 8 * 1024 * 1024, maximumDepth);
}

function releaseSourceVersion(relativePath) {
  const runtime = require('@klura/runtime/consumer');
  const parsed = runtime.parseRegistryReleaseSourcePath(relativePath, 'release source');
  return parsed.kind === 'release' ? parsed.version : null;
}

function assertReleaseVerifiableByBuildingRuntime(runtime, manifestLabel, release, index) {
  if (release.state !== 'installable') return;
  const buildingVersion = runtime.readConsumerRuntimeVersion();
  if (runtime.runtimeSupportsVersion(release.runtime_range, buildingVersion)) return;
  throw new Error(
    `${manifestLabel}.releases[${index}].runtime_range promises ` +
      `[${release.runtime_range.minimum_inclusive}, ${release.runtime_range.maximum_exclusive}) ` +
      `but the building runtime is ${buildingVersion}; the registry publishes only compatibility ` +
      'promises verified under a runtime inside the promised window',
  );
}

async function readReleaseInputs(runtime, factoryCompiler) {
  let packageDirectories;
  try {
    packageDirectories = fs.readdirSync(currentOptions.sourceRoot, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }
  const layout = factoryCompiler.TOOLS_PACKAGE_LAYOUT_V1;
  const packages = [];
  for (const entry of packageDirectories.sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const packageDirectory = path.join(currentOptions.sourceRoot, entry.name);
    const manifestLabel = `tools/${entry.name}/${layout.registryManifestFileName}`;
    const manifest = runtime.parseRegistryCatalogManifestBytes(
      readRegularFileBytes(
        path.join(packageDirectory, layout.registryManifestFileName),
        manifestLabel,
      ),
      manifestLabel,
    );
    const compiledEntries = manifest.releases.map((release, index) => {
      assertReleaseVerifiableByBuildingRuntime(runtime, manifestLabel, release, index);
      const sourcePath = runtime.parseRegistryReleaseSourcePath(
        release.source,
        `${manifestLabel}.releases[${index}].source`,
      );
      const compiled = factoryCompiler.compileRegistryReleaseEntry({
        registry_origin: currentOptions.registryOrigin,
        package_source: readStrictJson(
          path.join(packageDirectory, release.source),
          `tools/${entry.name}/${release.source}`,
          runtime.parseStrictJson,
          runtime.PUBLIC_CONTRACT_LIMITS.maxPackageDepth,
        ),
        catalog: runtime.projectRegistryReleaseCatalog(manifest, release),
      });
      if (
        sourcePath.kind === 'release' &&
        sourcePath.version !== compiled.package.package.version
      ) {
        throw new Error(
          `tools/${entry.name}/${release.source} must contain version ${sourcePath.version}`,
        );
      }
      if (
        sourcePath.kind === 'stable' &&
        compiled.package.package.version !== manifest.stable_version
      ) {
        throw new Error(
          `tools/${entry.name}/${layout.packageSourceFileName} must contain stable_version ${manifest.stable_version}`,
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
  const packages = await readReleaseInputs(runtime, require('@klura/runtime/factory-compiler'));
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
