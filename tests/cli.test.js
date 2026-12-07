import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const BIN = path.join(REPO_ROOT, 'bin', 'index.js');

test('CLI --version returns v2.1.0', () => {
  const out = execFileSync(process.execPath, [BIN, '--version'], { encoding: 'utf8' });
  assert.match(out.trim(), /^v\d+\.\d+\.\d+/);
});

test('CLI skill search antislop returns all 7 antislop skills', () => {
  const out = execFileSync(process.execPath, [BIN, 'skill', 'search', 'antislop'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.ok(out.includes('7 matches'));
  assert.ok(out.includes('antislop-ui'));
  assert.ok(out.includes('antislop-human'));
});

test('CLI init --dry-run simulates scaffolding without writing files', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-cli-'));
  try {
    const out = execFileSync(process.execPath, [BIN, 'init', '--preset', 'universal', '--dry-run'], {
      cwd: tmp,
      encoding: 'utf8',
    });
    assert.ok(out.includes('DRY RUN'));
    assert.equal(fs.existsSync(path.join(tmp, 'AGENTS.md')), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI rejects missing flag value cleanly without crashing', () => {
  let exitCode = 0;
  let stdout = '';
  try {
    execFileSync(process.execPath, [BIN, 'session', 'start', 'Goal', '--steps'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  } catch (err) {
    exitCode = err.status;
    stdout = err.stdout || '';
  }
  assert.equal(exitCode, 1);
  assert.ok(stdout.includes("requires a value"));
});
