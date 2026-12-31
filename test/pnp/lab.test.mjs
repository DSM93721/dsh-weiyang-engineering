import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFor, makePnpHarness } from './fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKER = join(HERE, 'write-worker.mjs');

function workspace() {
  return mkdtempSync(join(tmpdir(), 'dsh-pnp-lab-test-'));
}

function runChild(workspacePath, id, startAt) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER, workspacePath, id, String(startAt)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

test('pnp registration exposes three labs with bounded schemas and safe concurrency flags', () => {
  const harness = makePnpHarness();
  assert.deepEqual(harness.registered.map((item) => item.name).sort(), ['pnp_circuit', 'pnp_lab', 'pnp_lfp']);
  for (const definition of harness.registered) {
    assert.equal(definition.host, 'bound');
    assert.equal(definition.parameters.type, 'object');
    assert.equal(definition.parameters.additionalProperties, false);
    assert.equal(definition.output.schema.type, 'object');
    assert.equal(definition.output.schema.properties.text.type, 'string');
    assert.equal(typeof definition.execute, 'function');
    assert.equal(typeof definition.output.render, 'function');
  }
  assert.equal(harness.tool('pnp_lab').isConcurrencySafe({ action: 'status' }), true);
  assert.equal(harness.tool('pnp_lab').isConcurrencySafe({ action: 'claim_report' }), true);
  assert.equal(harness.tool('pnp_lab').isConcurrencySafe({ action: 'claim_add' }), false);
  assert.equal(harness.tool('pnp_lfp').isConcurrencySafe({ action: 'run' }), true);
  assert.equal(harness.tool('pnp_circuit').isConcurrencySafe({ action: 'dag' }), true);
  harness.dispose();
  assert.equal(harness.registered.length, 0);
  harness.dispose();
});

test('pnp_lab records claims, links, equivalence cycles and barrier flags in the legacy path', async () => {
  const harness = makePnpHarness();
  const ws = workspace();
  const exec = execFor(ws);
  try {
    const help = await harness.call('pnp_lab', { action: 'help' }, {});
    assert.equal(help.ok, true);
    assert.match(help.actions.join('\n'), /claim_report/);
    const barrier = await harness.call('pnp_lab', { action: 'barrier', relativizes: true, uniform: false }, {});
    assert.equal(barrier.ok, true);
    assert.match(barrier.warnings.join('\n'), /Relativizes/);
    assert.match(barrier.warnings.join('\n'), /Non-uniform/);
    assert.equal(barrier.checklist.uniform, false);

    const empty = await harness.call('pnp_lab', { action: 'status' }, exec);
    assert.equal(empty.ok, true);
    assert.equal(empty.claims, 0);
    assert.equal(empty.links, 0);
    assert.equal(existsSync(join(ws, '.pnp-lab')), false, 'read-only status must not create the store');

    const target = await harness.call('pnp_lab', {
      action: 'claim_add', id: 'P_ne_NP', statement: 'P is not NP', status: 'open',
    }, exec);
    assert.equal(target.ok, true, target.text);
    assert.equal(target.claim.id, 'P_ne_NP');
    const bridge = await harness.call('pnp_lab', {
      action: 'claim_add', id: 'PA_Con_bridge', statement: 'P=NP => PA proves Con(PA)', status: 'conditional', notes: 'audit',
    }, exec);
    assert.equal(bridge.ok, true, bridge.text);
    await harness.call('pnp_lab', {
      action: 'claim_add', id: 'P_eq_NP', statement: 'P = NP', status: 'open',
    }, exec);
    const equivalent = await harness.call('pnp_lab', {
      action: 'claim_link', from: 'PA_Con_bridge', to: 'P_ne_NP', relation: 'equivalent', assumption: 'PA consistent + Gödel II',
    }, exec);
    assert.equal(equivalent.ok, true, equivalent.text);
    assert.equal(equivalent.link.relation, 'equivalent');
    await harness.call('pnp_lab', {
      action: 'claim_link', from: 'P_eq_NP', to: 'P_ne_NP', relation: 'contradicts',
    }, exec);
    const duplicate = await harness.call('pnp_lab', {
      action: 'claim_link', from: 'PA_Con_bridge', to: 'P_ne_NP', relation: 'equivalent', assumption: 'PA consistent + Gödel II',
    }, exec);
    assert.equal(duplicate.ok, true);
    assert.match(duplicate.message, /already exists/);

    const report = await harness.call('pnp_lab', { action: 'claim_report', target: 'P_ne_NP' }, exec);
    assert.equal(report.ok, true);
    assert.equal(report.claimCount, 3);
    assert.equal(report.linkCount, 2);
    assert.ok(report.equivalents.includes('PA_Con_bridge'));
    assert.equal(report.contradicts.length, 1);
    assert.ok(report.cycles.some((cycle) => cycle.from === 'PA_Con_bridge' && cycle.to === 'P_ne_NP'));
    assert.ok(report.directImpliers.some((entry) => entry.id === 'PA_Con_bridge'));
    assert.match(report.note, /not a proof/);

    const conditional = await harness.call('pnp_lab', { action: 'claim_list', status: 'conditional' }, exec);
    assert.equal(conditional.count, 1);
    assert.equal(conditional.claims[0].id, 'PA_Con_bridge');
    const updated = await harness.call('pnp_lab', {
      action: 'claim_update', id: 'PA_Con_bridge', status: 'open', notes: 'downgraded after audit',
    }, exec);
    assert.equal(updated.ok, true, updated.text);
    assert.equal(updated.claim.status, 'open');
    assert.equal(updated.claim.notes, 'downgraded after audit');
    assert.equal(existsSync(join(ws, '.pnp-lab', 'claims.json')), true);
    const saved = JSON.parse(readFileSync(join(ws, '.pnp-lab', 'claims.json'), 'utf8'));
    assert.equal(saved.version, 1);
    assert.equal(Object.keys(saved.claims).length, 3);
    assert.equal(saved.links.length, 2);

    const duplicateClaim = await harness.call('pnp_lab', {
      action: 'claim_add', id: 'P_ne_NP', statement: 'duplicate', status: 'open',
    }, exec);
    assert.equal(duplicateClaim.ok, false);
    assert.equal(duplicateClaim.error, 'PNP_CLAIM_EXISTS');
    const proto = await harness.call('pnp_lab', {
      action: 'claim_add', id: '__proto__', statement: 'pollution attempt', status: 'note',
    }, exec);
    assert.equal(proto.ok, false);
    assert.equal(proto.error, 'PNP_INVALID_ID');
    assert.equal(Object.prototype.polluted, undefined);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test('pnp_lab reads legacy v1 ledgers and fails closed on corrupt or unsafe stores', async () => {
  const harness = makePnpHarness();
  const ws = workspace();
  try {
    mkdirSync(join(ws, '.pnp-lab'), { recursive: true });
    const ledgerPath = join(ws, '.pnp-lab', 'claims.json');
    writeFileSync(ledgerPath, JSON.stringify({
      version: 1,
      claims: {
        P_ne_NP: { id: 'P_ne_NP', statement: 'P is not NP', status: 'open' },
        Old_Claim: { id: 'Old_Claim', statement: 'old claim', status: 'external', notes: 'kept', updatedAt: '2026-12-30T00:00:00Z' },
      },
      links: [{ from: 'Old_Claim', to: 'P_ne_NP', relation: 'implies' }],
    }), 'utf8');
    const listed = await harness.call('pnp_lab', { action: 'claim_list' }, execFor(ws));
    assert.equal(listed.ok, true, listed.text);
    assert.equal(listed.count, 2);
    assert.equal(listed.claims.find((claim) => claim.id === 'P_ne_NP').notes, '');
    const report = await harness.call('pnp_lab', { action: 'claim_report' }, execFor(ws));
    assert.equal(report.ok, true);
    assert.ok(report.allImpliers.some((entry) => entry.id === 'Old_Claim'));

    const corrupt = '{broken';
    writeFileSync(ledgerPath, corrupt, 'utf8');
    const status = await harness.call('pnp_lab', { action: 'status' }, execFor(ws));
    assert.equal(status.ok, false);
    assert.equal(status.error, 'PNP_LEDGER_READ_FAILED');
    const write = await harness.call('pnp_lab', {
      action: 'claim_add', id: 'New_Claim', statement: 'must not overwrite', status: 'open',
    }, execFor(ws));
    assert.equal(write.ok, false);
    assert.equal(readFileSync(ledgerPath, 'utf8'), corrupt, 'corrupt store must not be overwritten');
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }

  const linkedWs = workspace();
  const outside = workspace();
  let linked = true;
  try {
    try {
      symlinkSync(outside, join(linkedWs, '.pnp-lab'), 'junction');
    } catch {
      linked = false;
    }
    if (linked) {
      const refused = await harness.call('pnp_lab', {
        action: 'claim_add', id: 'Escape', statement: 'should not escape', status: 'open',
      }, execFor(linkedWs));
      assert.equal(refused.ok, false);
      assert.equal(refused.error, 'PNP_LEDGER_UNSAFE_PATH');
      assert.equal(existsSync(join(outside, 'claims.json')), false);
    }
  } finally {
    rmSync(linkedWs, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('pnp_lab requires a workspace for ledger actions and validates input shape', async () => {
  const harness = makePnpHarness();
  const missing = await harness.call('pnp_lab', { action: 'status' }, {});
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'PNP_NO_WORKSPACE');
  const missingWrite = await harness.call('pnp_lab', {
    action: 'claim_add', id: 'X', statement: 'x', status: 'open',
  }, {});
  assert.equal(missingWrite.ok, false);
  assert.equal(missingWrite.error, 'PNP_NO_WORKSPACE');
  const unknownField = await harness.call('pnp_lab', { action: 'status', extra: true }, execFor(workspace()));
  assert.equal(unknownField.ok, false);
  assert.equal(unknownField.error, 'PNP_INVALID_INPUT');
  const invalidAction = await harness.call('pnp_lab', { action: 'nope' }, {});
  assert.equal(invalidAction.ok, false);
  assert.equal(invalidAction.error, 'PNP_INVALID_INPUT');
  const missingStatement = await harness.call('pnp_lab', { action: 'claim_add', id: 'X', status: 'open' }, execFor(workspace()));
  assert.equal(missingStatement.ok, false);
  assert.equal(missingStatement.error, 'PNP_INVALID_INPUT');
});

test('pnp_lab cross-process writers serialize and lose no acknowledged claim', { timeout: 30000 }, async () => {
  const harness = makePnpHarness();
  const ws = workspace();
  try {
    const startAt = Date.now() + 1200;
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) => runChild(ws, `race-${index}`, startAt)),
    );
    const parsed = results.map((result) => {
      assert.equal(result.code, 0, result.stderr);
      return JSON.parse(result.stdout);
    });
    const acknowledged = parsed.filter((item) => item.ok);
    assert.ok(acknowledged.length >= 1, 'at least one writer should succeed');
    assert.equal(parsed.filter((item) => !item.ok && item.error !== 'PNP_BUSY').length, 0);
    const saved = JSON.parse(readFileSync(join(ws, '.pnp-lab', 'claims.json'), 'utf8'));
    assert.equal(Object.keys(saved.claims).length, acknowledged.length);
    for (const item of acknowledged) assert.ok(saved.claims[item.id], `missing acknowledged claim ${item.id}`);
    const listed = await harness.call('pnp_lab', { action: 'claim_list' }, execFor(ws));
    assert.equal(listed.ok, true);
    assert.equal(listed.count, acknowledged.length);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});
