import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { handleResolveSkill } from '../lib/mcp/handlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('MCP STDIO server handles initialize, tools/list, and tools/call', async () => {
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
      if (line.trim()) {
        responses.push(JSON.parse(line));
      }
    }
  });

  const send = obj => proc.stdin.write(JSON.stringify(obj) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  send({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'orchestra_list_skills', arguments: { query: 'antislop' } },
  });

  await new Promise(resolve => {
    const check = setInterval(() => {
      if (responses.length >= 3) {
        clearInterval(check);
        resolve();
      }
    }, 30);
    setTimeout(() => {
      clearInterval(check);
      resolve();
    }, 4000);
  });

  proc.stdin.end();
  proc.kill();

  assert.equal(responses.length, 3);
  assert.equal(responses[0].result.serverInfo.name, 'orchestra-mcp');
  assert.equal(responses[1].result.tools.length, 6);
  const antislopList = JSON.parse(responses[2].result.content[0].text);
  assert.equal(antislopList.length, 7);
});

test('handleResolveSkill dynamically discovers installed local custom skills', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-mcp-'));
  try {
    const customDir = path.join(tmp, '.agents', 'skills', 'midtrans-payment');
    fs.mkdirSync(customDir, { recursive: true });
    fs.writeFileSync(
      path.join(customDir, 'skill.json'),
      JSON.stringify({
        name: 'midtrans-payment',
        version: '1.0.0',
        description: 'Midtrans payment gateway webhook integration',
        tags: ['midtrans', 'payment', 'webhook'],
      }),
      'utf8'
    );
    fs.writeFileSync(path.join(customDir, 'SKILL.md'), '# Midtrans Payment\nVerify signature_key.\n', 'utf8');

    const res = await handleResolveSkill(
      { task_description: 'implement midtrans payment webhook handler' },
      tmp
    );
    const text = res.content[0].text;
    assert.ok(text.includes('SKILL: MIDTRANS-PAYMENT'));
    assert.ok(text.includes('Verify signature_key.'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
