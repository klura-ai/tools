#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REVIEW_SCHEMA_VERSION = 1;
const PACKAGE_MAXIMUM_BYTES = 8 * 1024 * 1024;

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

function sortRecord(record, map) {
  return Object.fromEntries(
    Object.entries(record)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => [key, map(value, key)]),
  );
}

function projectCapability(capability) {
  return {
    authentication: capability.authentication,
    request_origins: capability.request_origins,
    navigation_origins: capability.navigation_origins,
    origin_traffic_policies: capability.origin_traffic_policies,
    browser_resources: capability.browser_resources,
    request_budget: {
      max_target_requests_per_call: capability.max_target_requests_per_call,
      max_encoded_outcome_bytes: capability.max_encoded_outcome_bytes,
      call_timeouts: capability.call_timeouts,
      call_retry_policy: capability.call_retry_policy,
    },
    strategies: capability.strategies.map(projectStrategy),
    collection:
      capability.collection === null
        ? null
        : {
            input_modes: capability.collection.input_modes,
            start_url_templates: capability.collection.start_url_templates,
            task_kinds: capability.collection.task_kinds,
            max_fanout_depth: capability.collection.max_fanout_depth,
            run_policy: capability.collection.run_policy,
          },
  };
}

function projectStrategy(strategy) {
  if (strategy.kind === 'http_request') {
    return {
      kind: strategy.kind,
      context: strategy.context,
      request: strategy.request,
      replay: strategy.replay,
    };
  }
  return {
    kind: strategy.kind,
    strategy_id: strategy.strategy_id,
    url: strategy.url,
    wait: strategy.wait,
    interaction: strategy.interaction,
    replay: strategy.replay,
  };
}

function projectPackage(toolPackage, registryVersion) {
  return {
    package_digest: registryVersion.package_digest,
    manifest_digest: registryVersion.manifest_digest,
    state: registryVersion.state,
    runtime_range: registryVersion.runtime_range,
    authentication_contracts: sortRecord(toolPackage.authentication_contracts, (contract) => ({
      login_url: contract.login_url,
      navigation_origins: contract.navigation_origins,
      origin_traffic_policies: contract.origin_traffic_policies,
      browser_resources: contract.browser_resources,
      check: contract.check,
    })),
    capabilities: sortRecord(toolPackage.capabilities, (capability) => projectCapability(capability)),
  };
}

function buildReviewSnapshot(index, loadPackage) {
  return {
    review_schema_version: REVIEW_SCHEMA_VERSION,
    packages: sortRecord(index.packages, (registryPackage) => ({
      stable_version: registryPackage.stable_version,
      versions: sortRecord(registryPackage.versions, (registryVersion) =>
        projectPackage(loadPackage(registryPackage, registryVersion), registryVersion),
      ),
    })),
  };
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
