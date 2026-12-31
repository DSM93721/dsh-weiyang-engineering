import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { closeSync, fstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runWrite, workspaceLedgerPath, workspaceLockPath } from '../lib/store.js';
import { campaignArgs } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const childScript = join(here, 'lock-child.mjs');

function workspace() {
  return mkdtempSync(join(tmpdir(), 'dsh-weiyang-lock-test-'));
}

function openCampaign(ws) {
  const opened = runWrite({ op: 'campaign.open', args: campaignArgs(), workspace: ws, sessionId: 'parent', now: Date.now() });
  assert.equal(opened.ok, true, opened.message);
  return opened;
}

function runChild(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [childScript], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

test('a freshly created empty lock file is live, not stolen', { timeout: 20000 }, () => {
  const ws = workspace();
  const opened = openCampaign(ws);
  const lockPath = workspaceLockPath(ws);
  // Simulate a writer in the publication window of the previous/foreign
  // file-based protocol. The current lock is a directory, but an empty file at
  // the same path must still be treated as a live lock, never silently removed.
  const fd = openSync(lockPath, 'wx', 0o600);
  let second;
  try {
    second = runWrite({
      op: 'cycle',
      args: { campaignId: opened.id, learned: 'second writer', newSubstantive: true, nextStep: 'x' },
      workspace: ws, sessionId: 'second', now: Date.now(),
    });
    assert.equal(second.ok, false);
    assert.equal(second.error, 'WEIYANG_BUSY');
    assert.doesNotThrow(() => fstatSync(fd), 'the held empty lock must still be open');
  } finally {
    closeSync(fd);
    try { unlinkSync(lockPath); } catch { /* cleanup only */ }
  }
});

test('concurrent writers with a pre-existing stale lock lose no acknowledged write', { timeout: 60000 }, async () => {
  const ws = workspace();
  const opened = openCampaign(ws);
  // Pre-create a stale regular-file lock from the previous protocol. Every
  // writer must recover it through the exclusive guard, then serialize.
  writeFileSync(workspaceLockPath(ws), JSON.stringify({ pid: 999999, at: Date.now(), token: 'stale' }), 'utf8');
  const startAt = Date.now() + 2500;
  const children = [];
  for (let index = 0; index < 16; index += 1) {
    children.push(runChild({
      WEYIANG_TEST_WS: ws, WEYIANG_TEST_CID: opened.id, WEYIANG_TEST_START: String(startAt), WEYIANG_TEST_INDEX: String(index),
    }));
  }
  const results = await Promise.all(children);
  const parsed = results.map((result) => {
    assert.equal(result.code, 0, result.stderr);
    try { return JSON.parse(result.stdout); } catch { return { ok: false, error: 'bad-stdout', stdout: result.stdout.slice(0, 200), stderr: result.stderr.slice(0, 200) }; }
  });
  const acknowledged = parsed.filter((item) => item.ok).length;
  assert.ok(acknowledged >= 1, 'at least one writer should succeed');
  assert.equal(parsed.filter((item) => !item.ok && item.error !== 'WEIYANG_BUSY').length, 0, 'only clean busy errors are acceptable');
  const ledger = JSON.parse(readFileSync(workspaceLedgerPath(ws), 'utf8'));
  assert.equal(Object.keys(ledger.cycles).length, acknowledged, 'every acknowledged write must have a persisted cycle');
  assert.equal(Object.keys(ledger.requests).length, acknowledged, 'every acknowledged write must have a persisted idempotency request');
  assert.equal(ledger.campaigns[opened.id].cycles, acknowledged);
});

test('concurrent writers with a stale lock and stale recovery guard lose no acknowledged write', { timeout: 60000 }, async () => {
  const ws = workspace();
  const opened = openCampaign(ws);
  const lockPath = workspaceLockPath(ws);
  const guardPath = `${lockPath}.recover`;
  const staleOwner = JSON.stringify({ pid: 999999, at: Date.now(), token: 'stale-owner' });
  for (const dir of [lockPath, guardPath]) {
    mkdirSync(dir, { mode: 0o700 });
    writeFileSync(join(dir, 'owner.json'), staleOwner, 'utf8');
  }
  const startAt = Date.now() + 2500;
  const children = [];
  for (let index = 0; index < 24; index += 1) {
    children.push(runChild({
      WEYIANG_TEST_WS: ws, WEYIANG_TEST_CID: opened.id, WEYIANG_TEST_START: String(startAt), WEYIANG_TEST_INDEX: String(index),
    }));
  }
  const results = await Promise.all(children);
  const parsed = results.map((result) => {
    assert.equal(result.code, 0, result.stderr);
    try { return JSON.parse(result.stdout); } catch { return { ok: false, error: 'bad-stdout' }; }
  });
  const acknowledged = parsed.filter((item) => item.ok).length;
  assert.ok(acknowledged >= 1, 'at least one writer should succeed');
  assert.equal(parsed.filter((item) => !item.ok && item.error !== 'WEIYANG_BUSY').length, 0, 'only clean busy errors are acceptable');
  const ledger = JSON.parse(readFileSync(workspaceLedgerPath(ws), 'utf8'));
  assert.equal(Object.keys(ledger.cycles).length, acknowledged);
  assert.equal(Object.keys(ledger.requests).length, acknowledged);
});
