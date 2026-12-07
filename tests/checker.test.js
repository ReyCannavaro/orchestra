import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { scanTruncation } from '../lib/checker/truncationRule.js';
import { scanAntiSlop } from '../lib/checker/antiSlopRule.js';
import { scanBatonScope } from '../lib/checker/batonScopeRule.js';
import { saveBaton } from '../lib/session/batonManager.js';
import { createInitialBaton } from '../lib/session/schema.js';

function withTempDir(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-chk-'));
  try {
    return fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('scanTruncation flags TODO and truncation placeholders in code files', () => {
  withTempDir(tmp => {
    const file = path.join(tmp, 'sample.js');
    fs.writeFileSync(file, [
      'export function calc() {',
      '  // ... rest of code',
      '  // TODO: finish logic',
      '  return 1;',
      '}',
    ].join('\n'), 'utf8');

    const issues = scanTruncation([file], tmp);
    assert.equal(issues.length, 2);
    assert.ok(issues.every(i => i.level === 'error'));
  });
});

test('scanAntiSlop detects slop gradients, dead controls, missing aria-label, and low contrast', () => {
  withTempDir(tmp => {
    const uiFile = path.join(tmp, 'Card.tsx');
    fs.writeFileSync(uiFile, [
      'export function Card() {',
      '  return (',
      '    <div className="bg-gradient-to-r from-purple-500 to-pink-500">',
      '      <a href="#">Broken Link</a>',
      '      <button onClick={() => {}}>Dead</button>',
      '      <button><svg width="16" height="16" /></button>',
      '      <p style={{ color: "#777777", backgroundColor: "#ffffff" }}>Low</p>',
      '    </div>',
      '  );',
      '}',
    ].join('\n'), 'utf8');

    const issues = scanAntiSlop([uiFile], tmp);
    const rules = new Set(issues.map(i => i.rule));
    assert.ok(rules.has('anti-slop'));
    assert.ok(rules.has('anti-slop-a11y'));
  });
});

test('scanAntiSlop detects low-contrast inline CSS hex pairs', () => {
  withTempDir(tmp => {
    const cssFile = path.join(tmp, 'card.css');
    fs.writeFileSync(cssFile, '.muted { color: #777777; background-color: #ffffff; }\n', 'utf8');

    const issues = scanAntiSlop([cssFile], tmp);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].rule, 'anti-slop-contrast');
  });
});

test('scanBatonScope blocks files outside active baton holder roleScopes', () => {
  withTempDir(tmp => {
    const baton = createInitialBaton('API Migration', {
      role: 'backend',
      roleScopes: {
        backend: ['src/api/**', 'src/db/**'],
        frontend: ['src/components/**'],
      },
    });
    saveBaton(tmp, baton);

    const apiFile = path.join(tmp, 'src', 'api', 'users.js');
    const uiFile = path.join(tmp, 'src', 'components', 'Button.tsx');
    fs.mkdirSync(path.dirname(apiFile), { recursive: true });
    fs.mkdirSync(path.dirname(uiFile), { recursive: true });
    fs.writeFileSync(apiFile, 'export const ok = true;\n', 'utf8');
    fs.writeFileSync(uiFile, 'export const bad = true;\n', 'utf8');

    const issues = scanBatonScope([apiFile, uiFile], tmp);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].rule, 'baton-scope');
    assert.ok(issues[0].message.includes('src/components/Button.tsx'));
  });
});
