import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createInitialBaton } from '../lib/session/schema.js';
import { loadBaton, saveBaton, appendADR } from '../lib/session/batonManager.js';
import { handleAcquireBaton, handleReleaseBaton } from '../lib/mcp/handlers.js';

async function withTempDir(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-baton-'));
  try {
    return await fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('createInitialBaton sets default 4-step roadmap and roleScopes', () => {
  const baton = createInitialBaton('Build Auth', {
    role: 'backend',
    roleScopes: { backend: ['src/auth/**'] },
  });

  assert.equal(baton.activeGoal, 'Build Auth');
  assert.equal(baton.baton.holder, 'backend');
  assert.equal(baton.baton.status, 'in_progress');
  assert.equal(baton.roadmap.length, 4);
  assert.deepEqual(baton.roleScopes, { backend: ['src/auth/**'] });
});

test('MCP baton acquire enforces Single-Writer Invariant until released or forced', async () => {
  await withTempDir(async tmp => {
    const first = JSON.parse((await handleAcquireBaton({ agent_role: 'backend', task_intent: 'DB work' }, tmp)).content[0].text);
    assert.equal(first.granted, true);

    const conflict = JSON.parse((await handleAcquireBaton({ agent_role: 'frontend', task_intent: 'UI work' }, tmp)).content[0].text);
    assert.equal(conflict.granted, false);
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.currentHolder, 'backend');

    const released = JSON.parse((await handleReleaseBaton({ summary_of_work: 'DB done', step_completed: 1 }, tmp)).content[0].text);
    assert.equal(released.released, true);

    const next = JSON.parse((await handleAcquireBaton({ agent_role: 'frontend', task_intent: 'UI work' }, tmp)).content[0].text);
    assert.equal(next.granted, true);
    assert.equal(next.batonHolder, 'frontend');

    const saved = loadBaton(tmp);
    assert.equal(saved.roadmap[0].status, 'completed');
    assert.equal(saved.roadmap[1].status, 'in_progress');
  });
});

test('appendADR writes architectural decisions to docs/ADR.md', () => {
  withTempDir(tmp => {
    const baton = createInitialBaton('Test ADR');
    baton.architecturalDecisions = ['ADR-001: Use node:test'];
    baton.touchedFiles = ['tests/baton.test.js'];
    saveBaton(tmp, baton);

    const adrPath = appendADR(tmp, baton);
    assert.ok(adrPath);
    const content = fs.readFileSync(adrPath, 'utf8');
    assert.ok(content.includes('ADR-001: Use node:test'));
    assert.ok(content.includes('tests/baton.test.js'));
  });
});
