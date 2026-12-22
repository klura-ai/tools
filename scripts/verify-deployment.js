#!/usr/bin/env node
'use strict';

// Installs every package of a built deployment with the locked, unmodified
// klura CLI. The CLI trusts only the public key it ships with, so this fails
// before publication when the signing secret does not belong to that key, or
// when a package is one the runtime refuses to install.

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REGISTRY_ORIGIN = 'https://registry.klura.ai';

// Preloaded into the CLI: answers registry requests from the built directory.
function serveDeployment(deployment) {
  const networkFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? input.href));
    if (url.origin !== REGISTRY_ORIGIN) return networkFetch(input, init);
    const file = path.join(deployment, path.normalize(url.pathname));
    return fs.existsSync(file)
      ? new Response(fs.readFileSync(file), { status: 200 })
      : new Response(null, { status: 404 });
  };
}

function cliPath() {
  const manifestPath = path.join(__dirname, '..', 'node_modules', '@klura', 'runtime', 'package.json');
  const { bin } = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  return path.join(path.dirname(manifestPath), typeof bin === 'string' ? bin : bin.klura);
}

function installPackage(packageId, deployment, home) {
  const result = spawnSync(
    process.execPath,
    ['--require', __filename, cliPath(), 'install', packageId, '--json'],
    {
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, KLURA_HOME: home, KLURA_VERIFY_DEPLOYMENT: deployment },
    },
  );
  let answer = null;
  try {
    answer = JSON.parse(result.stdout);
  } catch {
    // Reported below with whatever the CLI printed.
  }
  if (result.status !== 0 || answer?.action !== 'installed') {
    const detail = answer?.code ?? `${result.stdout}${result.stderr}`.trim().slice(0, 500);
    throw new Error(`the locked klura runtime cannot install ${packageId}: ${detail}`);
  }
}

function verifyDeployment(deployment) {
  const index = JSON.parse(
    fs.readFileSync(path.join(deployment, 'v1', 'index.signed.json'), 'utf8'),
  );
  const packageIds = Object.keys(index.payload.packages);
  if (packageIds.length === 0) throw new Error('the deployment contains no packages');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'klura-verify-deployment-'));
  try {
    for (const packageId of packageIds) installPackage(packageId, deployment, home);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  return packageIds;
}

if (require.main === module) {
  const [deployment] = process.argv.slice(2);
  if (!deployment) throw new Error('usage: verify-deployment.js <deployment-directory>');
  const packageIds = verifyDeployment(path.resolve(deployment));
  process.stdout.write(`installed ${packageIds.length} packages: ${packageIds.join(', ')}\n`);
} else if (process.env.KLURA_VERIFY_DEPLOYMENT) {
  serveDeployment(process.env.KLURA_VERIFY_DEPLOYMENT);
}

module.exports = { verifyDeployment };
