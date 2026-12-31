import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { campaignArgs, execFor, makeHarness } from './fixtures.mjs';

function workspace() {
  return mkdtempSync(join(tmpdir(), 'dsh-weiyang-test-'));
}

function probeArgs(campaignId, hypothesisId, overrides = {}) {
  return {
    campaignId,
    hypothesisId,
    question: '探针是否区分 A 与 B？',
    predictions: { ifTrue: 'A 优于 B', ifFalse: 'A 不优于 B' },
    costUnits: 5,
    stopIf: '无差异',
    ...overrides,
  };
}

test('registration exposes Weiyang tools without global guidance', () => {
  const harness = makeHarness();
  assert.deepEqual(harness.registered.map((item) => item.name).sort(), ['weiyang', 'weiyang_check', 'weiyang_gist', 'weiyang_method', 'weiyang_verify']);
  for (const tool of harness.registered) {
    assert.equal(tool.host, 'bound');
    assert.equal(tool.parameters.type, 'object');
    assert.equal(tool.parameters.additionalProperties, false);
    assert.equal(tool.output.schema.required.includes('text'), true);
    assert.equal(typeof tool.execute, 'function');
    assert.equal(typeof tool.output.render, 'function');
  }
  const methodTool = harness.registered.find((tool) => tool.name === 'weiyang_method');
  assert.match(methodTool.description, /静态工具提示/);
  assert.match(methodTool.description, /不是流程约束/);
  for (const id of ['dual-implementation-recompute', 'bit-layout-audit', 'unfiltered-enumeration', 'finite-vs-asymptotic', 'scope-implication-audit', 'review-correction-loop']) {
    assert.ok(methodTool.description.includes(id), id);
  }
  assert.equal(harness.sections.length, 0);
  harness.dispose();
  assert.equal(harness.registered.length, 0);
  assert.equal(harness.sections.length, 0);
});

test('map and check work without a workspace or session', async () => {
  const harness = makeHarness();
  const map = await harness.call('weiyang', { op: 'map' }, {});
  assert.equal(map.ok, true);
  assert.match(map.text, /未央/);
  assert.match(map.text, /probe\.drop/);
  const check = await harness.call('weiyang_check', {
    op: 'bayes:update',
    args: {
      prior: { lo: 0.4, hi: 0.4 },
      likelihood: { ifTrue: { lo: 0.8, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.2 } },
    },
  }, {});
  assert.equal(check.ok, true);
  assert.equal(check.v.direction, 'supports');
  const invalid = await harness.call('weiyang', { op: 'status', args: { extra: 1 } }, execFor(workspace()));
  assert.equal(invalid.ok, false);
  assert.match(invalid.text, /输入不合规/);
  const phantom = await harness.call('weiyang', { op: 'status', args: { campaignId: '__proto__' } }, execFor(workspace()));
  assert.equal(phantom.ok, false);
  assert.equal(phantom.error, 'WEIYANG_NOT_FOUND');
});

test('weiyang_verify exposes map/example, executes inline and file plans, and confines planPath', async () => {
  const harness = makeHarness();
  const ws = workspace();
  const example = await harness.call('weiyang_verify', { op: 'example' }, {});
  assert.equal(example.ok, true);
  assert.equal(example.plan.version, 1);
  const repro = await harness.call('weiyang_verify', { op: 'example', variant: 'numeric-repro' }, {});
  assert.equal(repro.ok, true);
  assert.equal(repro.plan.name, 'weiyang-verify-numeric-repro-example');
  const wrongVariant = await harness.call('weiyang_verify', { op: 'validate', variant: 'numeric-repro', plan: example.plan }, {});
  assert.equal(wrongVariant.ok, false);
  const map = await harness.call('weiyang_verify', { op: 'map' }, {});
  assert.equal(map.ok, true);
  assert.match(map.text, /weiyang_verify/);
  const inline = await harness.call('weiyang_verify', { op: 'run', plan: example.plan }, execFor(ws));
  assert.equal(inline.ok, true);
  assert.equal(inline.status, 'passed');
  writeFileSync(join(ws, 'plan.json'), JSON.stringify(example.plan), 'utf8');
  const fromFile = await harness.call('weiyang_verify', { op: 'run', planPath: 'plan.json' }, execFor(ws));
  assert.equal(fromFile.ok, true);
  assert.equal(fromFile.report.planHash, inline.report.planHash);
  const escaped = await harness.call('weiyang_verify', { op: 'run', planPath: '../outside.json' }, execFor(ws));
  assert.equal(escaped.ok, false);
  assert.equal(escaped.error, 'WEIYANG_VERIFY_UNSAFE_PATH');
  const invalid = await harness.call('weiyang_verify', { op: 'validate', plan: { ...example.plan, version: 2 } }, {});
  assert.equal(invalid.ok, false);
  assert.ok(Array.isArray(invalid.errors));
  harness.dispose();
});

test('weiyang_verify discovers project checks and gates them behind allowCommands', async () => {
  const harness = makeHarness();
  const ws = workspace();
  writeFileSync(join(ws, 'package.json'), JSON.stringify({
    scripts: {
      test: 'node -e "require(\'node:fs\').writeFileSync(\'ran.txt\', \'1\')"',
      lint: 'node -e "console.log(\'lint ok\')"',
      build: 'node -e "console.log(\'build ok\')"',
      'weird;name': 'node -e "process.exit(1)"',
    },
  }), 'utf8');
  const discovered = await harness.call('weiyang_verify', { op: 'discover' }, execFor(ws));
  assert.equal(discovered.ok, true);
  assert.equal(discovered.status, 'discovered');
  assert.equal(discovered.discovery.project, 'node');
  assert.equal(discovered.discovery.packageManager, 'npm');
  assert.deepEqual(discovered.discovery.checks.map((item) => item.id), ['test', 'lint', 'build']);
  assert.deepEqual(discovered.discovery.suggested, ['test']);
  assert.match(discovered.text, /project=node pm=npm/);
  assert.equal(existsSync(join(ws, 'ran.txt')), false);

  const refused = await harness.call('weiyang_verify', { op: 'gate', checks: ['test'] }, execFor(ws));
  assert.equal(refused.status, 'blocked');
  assert.equal(refused.error, 'WEIYANG_GATE_BLOCKED');
  assert.equal(existsSync(join(ws, 'ran.txt')), false);

  const passed = await harness.call('weiyang_verify', {
    op: 'gate', checks: ['test'], allowCommands: true,
  }, execFor(ws));
  assert.equal(passed.status, 'passed');
  assert.equal(passed.ok, true);
  assert.equal(passed.passed, 1);
  assert.equal(passed.total, 1);
  assert.equal(passed.results[0].command, 'npm run test --silent');
  assert.equal(existsSync(join(ws, 'ran.txt')), true);
  assert.match(passed.text, /gate=passed ok=1\/1/);

  const failed = await harness.call('weiyang_verify', {
    op: 'gate',
    allowCommands: true,
    commands: ['node -e "console.error(\'boom\'); process.exit(3)"'],
  }, execFor(ws));
  assert.equal(failed.status, 'failed');
  assert.equal(failed.ok, false);
  assert.equal(failed.results[0].exitCode, 3);
  assert.match(failed.results[0].tail, /boom/);
  assert.match(failed.text, /gate=failed/);
  assert.match(failed.text, /tail="/);

  const unknown = await harness.call('weiyang_verify', {
    op: 'gate', checks: ['nope'], allowCommands: true,
  }, execFor(ws));
  assert.equal(unknown.status, 'blocked');
  assert.equal(unknown.error, 'WEIYANG_GATE_UNKNOWN_CHECK');
  harness.dispose();
});

test('weiyang_verify project discovery covers common non-Node toolchains', async () => {
  const harness = makeHarness();
  const goWs = workspace();
  writeFileSync(join(goWs, 'go.mod'), 'module example.invalid/demo\n\ngo 1.22\n', 'utf8');
  const go = await harness.call('weiyang_verify', { op: 'discover' }, execFor(goWs));
  assert.equal(go.discovery.project, 'go');
  assert.equal(go.discovery.checks[0].command, 'go test ./...');
  const pyWs = workspace();
  writeFileSync(join(pyWs, 'pytest.ini'), '[pytest]\n', 'utf8');
  const py = await harness.call('weiyang_verify', { op: 'discover' }, execFor(pyWs));
  assert.equal(py.discovery.project, 'python');
  assert.equal(py.discovery.checks[0].command, 'python -m pytest -q');
  harness.dispose();
});

test('weiyang_verify project gate blocks unknown projects and unsafe cwd', async () => {
  const harness = makeHarness();
  const ws = workspace();
  const empty = await harness.call('weiyang_verify', { op: 'gate', allowCommands: true }, execFor(ws));
  assert.equal(empty.status, 'blocked');
  assert.equal(empty.error, 'WEIYANG_GATE_NO_CHECKS');
  const escaped = await harness.call('weiyang_verify', { op: 'discover', cwd: '..' }, execFor(ws));
  assert.equal(escaped.ok, false);
  assert.equal(escaped.error, 'WEIYANG_VERIFY_UNSAFE_PATH');
  const wrongField = await harness.call('weiyang_verify', {
    op: 'run', commands: ['node -e "process.exit(0)"'], allowCommands: true,
  }, execFor(ws));
  assert.equal(wrongField.ok, false);
  assert.match(wrongField.text, /仅用于 gate/);
  harness.dispose();
});

test('weiyang_method exposes history cards, compressed briefs, and structural audit', async () => {
  const harness = makeHarness();
  const map = await harness.call('weiyang_method', { op: 'map' }, {});
  assert.equal(map.ok, true);
  assert.equal(map.view.methods.length, 26);
  assert.match(map.text, /【静态方法习惯】/);
  assert.equal(map.view.habits, map.view.habits.trim());
  const brief = await harness.call('weiyang_method', {
    op: 'brief',
    situation: '实验出现异常，需要提出假说和可证伪预测',
    stage: 'probe',
  }, {});
  assert.equal(brief.ok, true);
  assert.match(brief.text, /【一句话】/);
  assert.ok(brief.brief.selection.some((item) => item.id === 'peirce-popper-kuhn'));
  const audit = await harness.call('weiyang_method', {
    op: 'audit',
    claim: '小样本结果可以推广到所有输入',
    methods: ['peirce-popper-kuhn'],
    baseline: '已有反例',
  }, {});
  assert.equal(audit.ok, true);
  assert.equal(audit.audit.status, 'needs-work');
  assert.ok(audit.audit.missingFields.includes('falsifier'));
  harness.dispose();
});

test('workspace ledger is shared across sessions, isolated across workspaces, and readable without creating files', async () => {
  const harness = makeHarness();
  const ws = workspace();
  const a = execFor(ws, 'session-a');
  const b = execFor(ws, 'session-b');
  const opened = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, a);
  assert.equal(opened.ok, true, opened.text);
  assert.equal(existsSync(join(ws, '.dsh', 'weiyang', 'ledger.json')), true);
  const received = await harness.call('weiyang', { op: 'status' }, b);
  assert.equal(received.ok, true);
  assert.equal(received.view.totals.campaigns, 1);
  const next = await harness.call('weiyang', { op: 'next' }, b);
  assert.equal(next.ok, true);
  assert.equal(next.view.mode, 'plan-probe');
  assert.match(next.text, /下一步/);
  const other = workspace();
  const statusOther = await harness.call('weiyang', { op: 'status' }, execFor(other, 'session-c'));
  assert.equal(statusOther.ok, true);
  assert.equal(statusOther.view.totals.campaigns, 0);
  assert.equal(existsSync(join(other, '.dsh')), false, 'read-only operation must not create directories');

  const empty = workspace();
  const readEmpty = await harness.call('weiyang', { op: 'next' }, execFor(empty, 'session-e'));
  assert.equal(readEmpty.ok, true);
  assert.equal(readEmpty.view.mode, 'idle');
  assert.equal(existsSync(join(empty, '.dsh')), false);
});

test('write responses include the next controller hint and probe results update belief', async () => {
  const harness = makeHarness();
  const ws = workspace();
  const exec = execFor(ws);
  const opened = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, exec);
  const campaignId = opened.id;
  const hypId = opened.hypotheses[0].id;
  assert.equal(opened.next.mode, 'plan-probe');
  const planned = await harness.call('weiyang', { op: 'probe.plan', args: probeArgs(campaignId, hypId) }, exec);
  assert.equal(planned.ok, true, planned.text);
  assert.equal(planned.next.mode, 'probe');
  assert.match(planned.text, /当前计划中的探针/);
  const result = await harness.call('weiyang', {
    op: 'probe.result',
    args: {
      probeId: planned.id,
      observation: 'A 的增益为 12%',
      source: '合成测试数据',
      access: 'direct',
      quality: 'moderate',
      likelihood: { ifTrue: { lo: 0.8, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.2 } },
    },
  }, exec);
  assert.equal(result.ok, true, result.text);
  assert.equal(result.update.direction, 'supports');
  assert.match(result.text, /信念更新/);
  const brief = await harness.call('weiyang', { op: 'brief', args: { campaignId } }, exec);
  assert.equal(brief.ok, true);
  assert.match(brief.text, /合成测试数据/);
  assert.match(brief.text, /边界：以上均为调用者自报/);
});

test('idempotency replays identical payloads and rejects conflicting reuse', async () => {
  const harness = makeHarness();
  const ws = workspace();
  const exec = execFor(ws);
  const args = { ...campaignArgs(), requestId: 'open-1' };
  const first = await harness.call('weiyang', { op: 'campaign.open', args }, exec);
  assert.equal(first.ok, true);
  assert.equal(first.replayed, false);
  const second = await harness.call('weiyang', { op: 'campaign.open', args }, exec);
  assert.equal(second.ok, true);
  assert.equal(second.replayed, true);
  assert.equal(second.id, first.id);
  const ledger = JSON.parse(readFileSync(join(ws, '.dsh', 'weiyang', 'ledger.json'), 'utf8'));
  assert.equal(Object.keys(ledger.campaigns).length, 1);
  assert.equal(Object.keys(ledger.requests).length, 1);
  const conflict = await harness.call('weiyang', {
    op: 'campaign.open',
    args: { ...campaignArgs({ title: '不同载荷' }), requestId: 'open-1' },
  }, exec);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error, 'WEIYANG_IDEMPOTENCY_CONFLICT');
  const ledgerAfter = JSON.parse(readFileSync(join(ws, '.dsh', 'weiyang', 'ledger.json'), 'utf8'));
  assert.equal(Object.keys(ledgerAfter.campaigns).length, 1);
});

test('secret-like input, missing session/workspace, and corrupt ledgers fail closed', async () => {
  const harness = makeHarness();
  const ws = workspace();
  const exec = execFor(ws);
  const secret = await harness.call('weiyang', {
    op: 'campaign.open',
    args: campaignArgs({ title: 'leak api_key=abcdef123456' }),
  }, exec);
  assert.equal(secret.ok, false);
  assert.equal(secret.error, 'WEIYANG_SENSITIVE_INPUT');
  assert.doesNotMatch(secret.text, /abcdef123456/);
  assert.equal(existsSync(join(ws, '.dsh', 'weiyang', 'ledger.json')), false);
  const tokenSamples = [
    // Synthesized at runtime so the fixture still exercises the credential scanner
    // without committing a literal credential-shaped string.
    ['xoxb', '123456789012', '123456789012', 'abcdefghijklmnopqrstuvwx'].join('-'),
    ['AIza', 'SyD-abcdefghijklmnopqrstuvwxyz0123456'].join(''),
    ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'abcdefghijklmnop'].join('.'),
  ];
  for (const sample of tokenSamples) {
    const blocked = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs({ title: `leak ${sample}` }) }, execFor(workspace()));
    assert.equal(blocked.ok, false, `credential shape should be rejected: ${sample.slice(0, 12)}`);
    assert.equal(blocked.error, 'WEIYANG_SENSITIVE_INPUT');
  }
  const benignLabel = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs({ title: 'token: budget checkpoint' }) }, execFor(workspace()));
  assert.equal(benignLabel.ok, true, 'ordinary prose containing token: should not be treated as a credential');

  const noSession = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, { agent: { session: { header: { cwd: ws } } } });
  assert.equal(noSession.ok, false);
  assert.equal(noSession.error, 'WEIYANG_NO_SESSION');
  const noWorkspace = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, { agent: { session: { id: 's', header: {} } } });
  assert.equal(noWorkspace.ok, false);
  assert.equal(noWorkspace.error, 'WEIYANG_NO_WORKSPACE');

  const corruptWs = workspace();
  const corruptDir = join(corruptWs, '.dsh', 'weiyang');
  await harness.call('weiyang', { op: 'status' }, execFor(corruptWs));
  // Create the directory through a successful write, then corrupt the file.
  const opened = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, execFor(corruptWs));
  assert.equal(opened.ok, true);
  writeFileSync(join(corruptDir, 'ledger.json'), '{broken', 'utf8');
  const badRead = await harness.call('weiyang', { op: 'status' }, execFor(corruptWs));
  assert.equal(badRead.ok, false);
  assert.equal(badRead.error, 'WEIYANG_LEDGER_READ_FAILED');
  const badWrite = await harness.call('weiyang', { op: 'cycle', args: { campaignId: opened.id, learned: 'x', newSubstantive: true, nextStep: 'y' } }, execFor(corruptWs));
  assert.equal(badWrite.ok, false);
  assert.equal(readFileSync(join(corruptDir, 'ledger.json'), 'utf8'), '{broken');

  // Syntactically valid JSON with a malformed nested object must also fail
  // closed on reads rather than crash or look like an empty workspace.
  const nestedWs = workspace();
  const nestedExec = execFor(nestedWs);
  const nestedOpened = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, nestedExec);
  assert.equal(nestedOpened.ok, true);
  const nestedPath = join(nestedWs, '.dsh', 'weiyang', 'ledger.json');
  const nested = JSON.parse(readFileSync(nestedPath, 'utf8'));
  nested.campaigns[nestedOpened.id].budget = {};
  const nestedRaw = JSON.stringify(nested);
  writeFileSync(nestedPath, nestedRaw, 'utf8');
  const nestedRead = await harness.call('weiyang', { op: 'status' }, nestedExec);
  assert.equal(nestedRead.ok, false);
  assert.equal(nestedRead.error, 'WEIYANG_LEDGER_READ_FAILED');
  assert.equal(readFileSync(nestedPath, 'utf8'), nestedRaw);

  const historyWs = workspace();
  const historyExec = execFor(historyWs);
  const historyOpened = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, historyExec);
  const historyProbe = await harness.call('weiyang', { op: 'probe.plan', args: probeArgs(historyOpened.id, historyOpened.hypotheses[0].id) }, historyExec);
  assert.equal(historyProbe.ok, true);
  const historyPath = join(historyWs, '.dsh', 'weiyang', 'ledger.json');
  const historyLedger = JSON.parse(readFileSync(historyPath, 'utf8'));
  historyLedger.hypotheses[historyOpened.hypotheses[0].id].beliefHistory = [null];
  const historyRaw = JSON.stringify(historyLedger);
  writeFileSync(historyPath, historyRaw, 'utf8');
  const historyStatus = await harness.call('weiyang', { op: 'status' }, historyExec);
  assert.equal(historyStatus.ok, false);
  const historyBrief = await harness.call('weiyang', { op: 'brief', args: { campaignId: historyOpened.id } }, historyExec);
  assert.equal(historyBrief.ok, false);
  const historyWrite = await harness.call('weiyang', {
    op: 'probe.result',
    args: {
      probeId: historyProbe.id, observation: 'x', source: 'x', access: 'direct', quality: 'weak',
      likelihood: { ifTrue: { lo: 0.8, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.2 } },
    },
  }, historyExec);
  assert.equal(historyWrite.ok, false);
  assert.equal(readFileSync(historyPath, 'utf8'), historyRaw);
});

test('forecast resolve and check tool expose calibration without claiming validation', async () => {
  const harness = makeHarness();
  const ws = workspace();
  const exec = execFor(ws);
  const opened = await harness.call('weiyang', { op: 'campaign.open', args: campaignArgs() }, exec);
  const fc = await harness.call('weiyang', {
    op: 'forecast',
    args: { campaignId: opened.id, question: 'A 会赢', probability: 0.7, resolutionCriteria: '预注册比较', resolveBy: '下一轮', owner: 'lead' },
  }, exec);
  assert.equal(fc.ok, true);
  const resolved = await harness.call('weiyang', {
    op: 'forecast.resolve',
    args: { forecastId: fc.id, outcome: true, evidence: '合成结果', resolvedBy: 'lead' },
  }, exec);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.record.brier, 0.09);
  const brief = await harness.call('weiyang', { op: 'brief', args: { campaignId: opened.id } }, exec);
  assert.match(brief.text, /Brier=0\.09/);
  const check = await harness.call('weiyang_check', {
    op: 'calibration:score',
    args: { forecasts: [{ probability: 0.7, outcome: true }] },
  }, exec);
  assert.equal(check.v.brier, 0.09);
  assert.match(check.v.note, /自报/);
  const invalid = await harness.call('weiyang_check', { op: 'nope', args: {} }, exec);
  assert.equal(invalid.ok, false);
});
