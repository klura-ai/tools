#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PACKAGE_MAXIMUM_BYTES = 8 * 1024 * 1024;

function consumerRuntime() {
  return require('@klura/runtime/consumer');
}

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--deployment' || argument === '--output') {
      if (options[argument] !== undefined) throw new Error(`duplicate ${argument}`);
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value`);
      options[argument] = value;
      index += 1;
      continue;
    }
    if (argument === '--help') {
      process.stdout.write('usage: package-review.js --deployment <directory> --output <file>\n');
      process.exit(0);
    }
    throw new Error(`unknown argument ${argument}`);
  }
  if (!options['--deployment'] || !options['--output']) {
    throw new Error('--deployment and --output are required');
  }
  return {
    deployment: path.resolve(options['--deployment']),
    output: path.resolve(options['--output']),
  };
}

// The projection itself lives in the runtime (`projectPackageForReview` and
// friends) so its exhaustiveness over strategy tiers and contract fields is
// compiler-checked and drift-tested next to the contracts it projects. These
// exports stay as thin delegates for this repository's tooling.
function projectCapability(capability) {
  return consumerRuntime().projectCapabilityForReview(capability);
}

function projectStrategy(strategy) {
  return consumerRuntime().projectStrategyForReview(strategy);
}

function projectPackage(toolPackage, registryVersion) {
  return consumerRuntime().projectPackageForReview(toolPackage, registryVersion);
}

function buildReviewSnapshot(index, loadPackage) {
  return consumerRuntime().buildPackageReviewSnapshot(index, loadPackage);
}

function parseUnsignedOrSignedIndex(bytes, runtime) {
  const value = runtime.parseStrictJson(bytes, 'static registry index', 16 * 1024 * 1024, 12);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const keys = Object.keys(value).sort();
    if (keys.length === 1 && keys[0] === 'payload') return runtime.parseRegistryIndex(value.payload);
  }
  return runtime.parseSignedRegistryIndex(value).payload;
}

function readDeployment(deployment, runtime) {
  const index = parseUnsignedOrSignedIndex(
    fs.readFileSync(path.join(deployment, 'v1', 'index.signed.json')),
    runtime,
  );
  const loadPackage = (registryPackage, registryVersion) => {
    const expectedUrl = `/v1/packages/${registryVersion.package_digest}.json`;
    const url = new URL(registryVersion.package_url);
    if (url.pathname !== expectedUrl || url.search || url.hash) {
      throw new Error(
        `${registryPackage.package_id}@${registryVersion.version} has an unexpected package URL`,
      );
    }
    const file = path.join(deployment, 'v1', 'packages', `${registryVersion.package_digest}.json`);
    const bytes = fs.readFileSync(file);
    if (bytes.byteLength !== registryVersion.package_bytes) {
      throw new Error(`${registryPackage.package_id}@${registryVersion.version} package byte count differs`);
    }
    if (runtime.sha256Digest(bytes) !== registryVersion.package_digest) {
      throw new Error(`${registryPackage.package_id}@${registryVersion.version} package digest differs`);
    }
    const toolPackage = runtime.parsePublicToolPackage(
      runtime.parseStrictJson(
        bytes,
        `${registryPackage.package_id}@${registryVersion.version}`,
        PACKAGE_MAXIMUM_BYTES,
        runtime.PUBLIC_CONTRACT_LIMITS.maxPackageDepth,
      ),
    );
    if (
      toolPackage.package_id !== registryPackage.package_id ||
      toolPackage.version !== registryVersion.version ||
      toolPackage.manifest_digest !== registryVersion.manifest_digest
    ) {
      throw new Error(`${registryPackage.package_id}@${registryVersion.version} does not match index identity`);
    }
    return toolPackage;
  };
  return buildReviewSnapshot(index, loadPackage);
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const runtime = require('@klura/runtime/consumer');
  const snapshot = readDeployment(options.deployment, runtime);
  fs.mkdirSync(path.dirname(options.output), { recursive: true, mode: 0o700 });
  fs.writeFileSync(options.output, `${runtime.canonicalJson(snapshot)}\n`, { mode: 0o600 });
}

if (require.main === module) main();

module.exports = { buildReviewSnapshot, projectCapability, projectPackage, projectStrategy };
