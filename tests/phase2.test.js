import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildRepoMapData, renderRepoMapMarkdown } from '../lib/map/index.js';
import { runWorktreeOrchestrator } from '../lib/runner/index.js';
import { createConsoleServer } from '../lib/console/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('repo map builder produces structured package, entrypoints, and skills summary', () => {
  const data = buildRepoMapData(REPO_ROOT);
  assert.equal(data.package.name, 'orchestra-nv');
  assert.ok(data.entrypoints.includes('bin/index.js'));
  const md = renderRepoMapMarkdown(data);
  assert.ok(md.includes('# Orchestra Compressed Repository Map'));
  assert.ok(md.includes('bin/index.js'));
});

test('MCP server supports resources/list and resources/read for orchestra://repo-map', async () => {
  const proc = spawn(process.execPath, [path.join(REPO_ROOT, 'bin', 'index.js'), 'mcp'], {
    cwd: REPO_ROOT,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let buffer = '';
  proc.stdout.on('data', chunk => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (line.trim()) responses.push(JSON.parse(line));
    }
  });

  const send = obj => proc.stdin.write(JSON.stringify(obj) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  send({ jsonrpc: '2.0', id: 2, method: 'resources/list', params: {} });
  send({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'orchestra://repo-map' } });

  await new Promise(resolve => {
    const t = setInterval(() => {
      if (responses.length >= 3) {
        clearInterval(t);
        resolve();
      }
    }, 30);
    setTimeout(() => {
      clearInterval(t);
      resolve();
    }, 4000);
  });

  proc.stdin.end();
  proc.kill();

  assert.equal(responses.length, 3);
  assert.ok(responses[0].result.capabilities.resources !== undefined);
  assert.equal(responses[1].result.resources.length, 4);
  assert.ok(responses[2].result.contents[0].text.includes('Orchestra Compressed Repository Map'));
});

test('runWorktreeOrchestrator isolates task in git worktree, verifies gate, merges, and cleans up', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-wt-'));
  try {
    execSync('git init', { cwd: tmp, stdio: 'ignore' });
    execSync('git config user.email "test@orchestra.local"', { cwd: tmp, stdio: 'ignore' });
    execSync('git config user.name "Orchestra Test"', { cwd: tmp, stdio: 'ignore' });
    fs.writeFileSync(path.join(tmp, 'README.md'), '# Test Repo\n', 'utf8');
    execSync('git add . && git commit -m "init"', { cwd: tmp, stdio: 'ignore' });

    const code = await runWorktreeOrchestrator(
      'Create utility module',
      {
        role: 'backend',
        cmd: `node -e "require('fs').writeFileSync('util.js', 'export const add = (a, b) => a + b;\\n')"`,
        autoMerge: true,
      },
      tmp
    );

    assert.equal(code, 0);
    assert.equal(fs.existsSync(path.join(tmp, 'util.js')), true);
    const wtList = execSync('git worktree list', { cwd: tmp, encoding: 'utf8' });
    assert.ok(!wtList.includes('.orchestra/worktrees'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('console HTTP server serves JSON telemetry at /api/state and HTML at /', async () => {
  const server = createConsoleServer(REPO_ROOT);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const apiRes = await fetch(`http://127.0.0.1:${port}/api/state`);
    assert.equal(apiRes.status, 200);
    const json = await apiRes.json();
    assert.equal(json.workspace, REPO_ROOT);
    assert.ok(json.agentHealth.validFilesCount >= 4);

    const htmlRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Telemetry Console'));
    assert.ok(html.includes('#1D4ED8'));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
