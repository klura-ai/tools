'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { verifyDeployment } = require('./verify-deployment');

test('a deployment signed by a key the runtime does not trust is refused', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'klura-verify-deployment-test-'));
  try {
    const tools = path.join(root, 'tools');
    fs.cpSync(path.join(__dirname, '..', 'tools', 'npm'), path.join(tools, 'npm'), {
      recursive: true,
    });
    const { privateKey } = generateKeyPairSync('ed25519');
    const output = path.join(root, 'public');
    execFileSync(
      process.execPath,
      [
        path.join(__dirname, 'build-static-registry.js'),
        '--registry-origin',
        'https://registry.klura.ai',
        '--source-root',
        tools,
        '--output',
        output,
      ],
      {
        env: {
          ...process.env,
          KLURA_REGISTRY_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
        },
      },
    );
    assert.throws(() => verifyDeployment(output), /cannot install npm: registry_invalid/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
