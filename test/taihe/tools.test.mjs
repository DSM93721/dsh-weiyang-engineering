import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sessionFileStem } from '../../lib/taihe/engine.js';
import {
  archiveArgs,
  bioArgs,
  clarifyArgs,
  councilArgs,
  designArgs,
  evidenceArgs,
  frameArgs,
  incidentArgs,
  inferenceArgs,
  makeHarness,
  pathOpenArgs,
  pathProposeArgs,
  planArgs,
  reviewArgs,
  selfReflectArgs,
} from './fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKER = join(HERE, 'write-worker.mjs');

function makeWorkspace() {
  return mkdtempSync(join(tmpdir(), 'dsh-taihe-test-'));
}

function execFor(cwd, sessionId = 'session-test') {
  return { agent: { id: sessionId, session: { id: sessionId, header: { cwd } } } };
}

function ledgerPath(cwd, sessionId = 'session-test') {
  return join(cwd, '.dsh', 'taihe', 'sessions', `${sessionFileStem(sessionId)}.json`);
}

function fallbackPath(workspace, sessionId) {
  const workspaceKey = createHash('sha256').update(resolve(workspace), 'utf8').digest('hex').slice(0, 8);
  return join(tmpdir(), 'dsh-taihe', 'sessions', `${sessionFileStem(sessionId)}-${workspaceKey}.json`);
}

function jsonType(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function assertOutput(value, schema, path = 'output') {
  assert.notEqual(value, undefined, `${path}: undefined is not JSON`);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = jsonType(value);
    assert.ok(types.includes(actual) || (types.includes('number') && actual === 'integer'), `${path}: expected ${types.join('|')}, got ${actual}`);
  }
  if (schema.enum) assert.ok(schema.enum.includes(value), `${path}: enum`);
  if (schema.required) {
    for (const key of schema.required) assert.ok(Object.prototype.hasOwnProperty.call(value, key), `${path}.${key}: required`);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (schema.properties && Object.prototype.hasOwnProperty.call(schema.properties, key)) assertOutput(child, schema.properties[key], `${path}.${key}`);
    }
  }
  if (Array.isArray(value) && schema.items) value.forEach((item, index) => assertOutput(item, schema.items, `${path}[${index}]`));
}

function assertNoUndefined(value, path = 'value') {
  assert.notEqual(value, undefined, `${path}: undefined is not lossless JSON`);
  if (Array.isArray(value)) value.forEach((item, index) => assertNoUndefined(item, `${path}[${index}]`));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) assertNoUndefined(child, `${path}.${key}`);
  }
}

const SUPPORTED_SCHEMA_KEYS = new Set([
  'type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const',
  'description', 'title', 'default', 'examples', 'minItems', 'maxItems', 'uniqueItems',
  'minLength', 'maxLength', 'pattern',
]);

function assertSupportedSchema(schema, path = 'schema') {
  if (!schema || typeof schema !== 'object') return;
  for (const key of Object.keys(schema)) assert.ok(SUPPORTED_SCHEMA_KEYS.has(key), `${path}: unsupported schema keyword ${key}`);
  if (schema.properties) {
    for (const [key, child] of Object.entries(schema.properties)) assertSupportedSchema(child, `${path}.properties.${key}`);
  }
  for (const key of schema.required || []) assert.ok(schema.properties && Object.prototype.hasOwnProperty.call(schema.properties, key), `${path}: required key missing: ${key}`);
  if (schema.items) assertSupportedSchema(schema.items, `${path}.items`);
}

async function call(harness, tool, args, exec) {
  const result = await harness.call(tool, args, exec);
  const definition = harness.tool(tool);
  assertNoUndefined(result, `${tool}.result`);
  assertOutput(result, definition.output.schema, `${tool}.output`);
  return result;
}

test('registration exposes combined engineering tools with compact schemas and safe concurrency flags', () => {
  const harness = makeHarness();
  assert.deepEqual(harness.registered.map((definition) => definition.name).sort(), ['weiyang', 'weiyang_check', 'weiyang_gist', 'weiyang_method', 'weiyang_taihe', 'weiyang_verify']);
  assert.equal(harness.sections.length, 0);
  for (const definition of harness.registered) {
    assert.equal(definition.host, 'bound');
    assert.equal(definition.parameters.type, 'object');
    assert.equal(definition.parameters.additionalProperties, false);
    assertSupportedSchema(definition.parameters, `${definition.name}.parameters`);
    assertSupportedSchema(definition.output.schema, `${definition.name}.output.schema`);
    assertNoUndefined(definition.parameters, `${definition.name}.parameters`);
    assertNoUndefined(definition.output.schema, `${definition.name}.output.schema`);
    assert.equal(definition.output.schema.type, 'object');
    assert.equal(definition.output.schema.properties.text.type, 'string');
  }
  const taihe = harness.tool('weiyang_taihe');
  assert.equal(taihe.parameters.properties.op.enum.length, 20);
  assert.equal(taihe.isConcurrencySafe({ op: 'map' }), true);
  assert.equal(taihe.isConcurrencySafe({ op: 'status' }), true);
  assert.equal(taihe.isConcurrencySafe({ op: 'path.status' }), true);
  assert.equal(taihe.isConcurrencySafe({ op: 'frame' }), false);
  assert.equal(taihe.isConcurrencySafe({ op: 'path.observe' }), false);
  assert.equal(harness.tool('weiyang_check').isConcurrencySafe({}), true);
  assert.equal(harness.tool('weiyang_gist').isConcurrencySafe({ text: 'x', question: 'x' }), true);
  assert.equal(harness.tool('weiyang_verify').isConcurrencySafe({ op: 'map' }), true);
  assert.equal(harness.tool('weiyang_verify').isConcurrencySafe({ op: 'run' }), true);
  assert.equal(harness.tool('weiyang_verify').isConcurrencySafe({ op: 'run', allowCommands: true }), false);
  assert.equal(harness.tool('weiyang_method').isConcurrencySafe({ op: 'brief', situation: 'x' }), true);
  const schemaChars = JSON.stringify(taihe.parameters).length + taihe.description.length;
  assert.ok(schemaChars < 3000, `outer weiyang_taihe schema+description should stay compact, got ${schemaChars}`);
  harness.dispose();
  harness.dispose();
  assert.equal(harness.registered.length, 0);
  assert.equal(harness.sections.length, 0);
});

test('map and status are read-only and do not create .dsh on a new workspace', async () => {
  const ws = makeWorkspace();
  try {
    const harness = makeHarness();
    const exec = execFor(ws, 'empty-session');
    const map = await call(harness, 'weiyang_taihe', { op: 'map' }, exec);
    assert.equal(map.ok, true);
    assert.match(map.text, /太和兼容台账/);
    assert.equal(existsSync(join(ws, '.dsh')), false);
    const status = await call(harness, 'weiyang_taihe', { op: 'status' }, exec);
    assert.equal(status.ok, true);
    assert.match(status.text, /尚无记录/);
    assert.equal(existsSync(join(ws, '.dsh')), false);
    const missing = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId: 'case-missing' } }, exec);
    assert.equal(missing.ok, false);
    assert.equal(missing.error, 'TAIHE_CASE_NOT_FOUND');
    assert.equal(existsSync(join(ws, '.dsh')), false);
    harness.dispose();
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test('weiyang_check supports inherited single and batch calls, including partial batch failure', async () => {
  const harness = makeHarness();
  const single = await call(harness, 'weiyang_check', { op: 'math:eval', args: { expr: '2^70', dp: 0 } }, {});
  assert.equal(single.ok, true);
  assert.equal(single.v.value, '1180591620717411303424');
  const batch = await call(harness, 'weiyang_check', {
    jobs: [
      { op: 'math:eval', args: { expr: '6*7' } },
      { op: 'logic:check', args: { given: ['p -> q', 'p'], assert: 'q' } },
      { op: 'nope', args: {} },
      { op: 'math:eval', args: { expr: '1/0' } },
    ],
  }, {});
  assert.equal(batch.ok, false);
  assert.equal(batch.jobs, 4);
  assert.equal(batch.failed, 2);
  assert.equal(batch.results[0].ok, true);
  assert.equal(batch.results[1].v.entail, 'VALID');
  assert.equal(batch.results[2].ok, false);
  assert.match(batch.results[3].err, /divide by zero/);
  const invalid = await call(harness, 'weiyang_check', { op: 'nope', args: {} }, {});
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error, 'WEIYANG_INVALID_INPUT');
  const badArgs = await call(harness, 'weiyang_check', { op: 'math:eval', args: [] }, {});
  assert.equal(badArgs.ok, false);
  harness.dispose();
});

test('full ledger lifecycle runs through two tools and writes one session ledger', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const exec = execFor(ws, 'lifecycle-session');
    const frame = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, exec);
    assert.equal(frame.ok, true, frame.text);
    const caseId = frame.caseId;
    assert.equal(existsSync(ledgerPath(ws, 'lifecycle-session')), true);
    const ev = await call(harness, 'weiyang_taihe', { op: 'evidence', args: evidenceArgs(caseId) }, exec);
    assert.equal(ev.ok, true, ev.text);
    const inf = await call(harness, 'weiyang_taihe', { op: 'test', args: inferenceArgs(caseId) }, exec);
    assert.equal(inf.ok, true, inf.text);
    const cou = await call(harness, 'weiyang_taihe', { op: 'council', args: councilArgs(caseId) }, exec);
    assert.equal(cou.ok, true, cou.text);
    const cla = await call(harness, 'weiyang_taihe', { op: 'clarify', args: clarifyArgs(caseId) }, exec);
    assert.equal(cla.ok, true, cla.text);
    const inc = await call(harness, 'weiyang_taihe', { op: 'incident', args: incidentArgs(caseId) }, exec);
    assert.equal(inc.ok, true, inc.text);
    assert.match(inc.incidentId, /^incident-/);
    const arc = await call(harness, 'weiyang_taihe', { op: 'archive', args: archiveArgs(caseId) }, exec);
    assert.equal(arc.ok, true, arc.text);
    assert.match(arc.archiveId, /^archive-/);
    const des = await call(harness, 'weiyang_taihe', {
      op: 'design',
      args: designArgs(caseId, {
        bio: bioArgs(),
        tests: [{
          test: '循环试验',
          trial: 'run-1',
          result: '合成结果',
          evidence: '合成记录 T-1',
          comparison: '普通机械紧固（非仿生基线）',
        }],
      }),
    }, exec);
    assert.equal(des.ok, true, des.text);
    assert.match(des.designId, /^design-/);
    const ref = await call(harness, 'weiyang_taihe', { op: 'reflect', args: selfReflectArgs(caseId) }, exec);
    assert.equal(ref.ok, true, ref.text);
    const plan = await call(harness, 'weiyang_taihe', { op: 'act.plan', args: planArgs(caseId) }, exec);
    assert.equal(plan.ok, true, plan.text);
    const review = await call(harness, 'weiyang_taihe', { op: 'act.review', args: reviewArgs(caseId, plan.planId) }, exec);
    assert.equal(review.ok, true, review.text);

    const open = await call(harness, 'weiyang_taihe', { op: 'path.open', args: pathOpenArgs() }, exec);
    assert.equal(open.ok, true, open.text);
    const obs = await call(harness, 'weiyang_taihe', { op: 'path.observe', args: { subject: 'delivery', observation: '新工具已注册', basis: 'Tool.listTools', next: '继续实机验收' } }, exec);
    assert.equal(obs.ok, true, obs.text);
    const prop = await call(harness, 'weiyang_taihe', { op: 'path.propose', args: pathProposeArgs() }, exec);
    assert.equal(prop.ok, true, prop.text);
    const audit = await call(harness, 'weiyang_taihe', { op: 'path.audit', args: {
      subject: 'delivery', artifact: 'dsh-taihe/preset', protocol: 'delivery',
      checks: ['evidence', 'counterexample', 'cost', 'safety', 'handoff'].map((id) => ({ id, status: 'clear', basis: `检查 ${id}` })),
      auditor: 'fresh', reviewer: 'independent-reviewer', author: 'lead',
    } }, exec);
    assert.equal(audit.ok, true, audit.text);
    assert.equal(audit.verdict, 'PASS');
    const handoff = await call(harness, 'weiyang_taihe', { op: 'path.handoff', args: {
      subject: 'delivery', from: 'lead', to: 'user', artifact: 'dsh-taihe/preset', next: '用户新建会话实机验收',
      receiverAck: true, receiverResponse: 'accepted', receiverRestatement: ['目标', '证据', '未竟项', '下一步', '停止线'],
    } }, exec);
    assert.equal(handoff.ok, true, handoff.text);
    // No audit after this handoff: completion is not claimed.
    let subjectView = await call(harness, 'weiyang_taihe', { op: 'status', args: { subject: 'delivery', format: 'json' } }, exec);
    assert.equal(subjectView.ok, true);
    assert.equal(subjectView.view.selectedPath.handoffStatus.state, 'awaiting-audit');
    const postHandoffAudit = await call(harness, 'weiyang_taihe', { op: 'path.audit', args: {
      subject: 'delivery', artifact: 'dsh-taihe/preset', protocol: 'delivery',
      checks: ['evidence', 'counterexample', 'cost', 'safety', 'handoff'].map((id) => ({ id, status: 'clear', basis: `交接后复核 ${id}` })),
      auditor: 'fresh', reviewer: 'independent-reviewer-2', author: 'lead',
    } }, exec);
    assert.equal(postHandoffAudit.verdict, 'PASS');
    subjectView = await call(harness, 'weiyang_taihe', { op: 'status', args: { subject: 'delivery', format: 'json' } }, exec);
    assert.equal(subjectView.view.selectedPath.handoffStatus.state, 'completed-reported');
    assert.equal(subjectView.view.selectedPath.proposalStatus.state, 'established-reported');

    const caseStatus = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId } }, exec);
    assert.equal(caseStatus.ok, true);
    assert.match(caseStatus.text, /evidence 1/);
    assert.match(caseStatus.text, /plans 1/);
    const jsonStatus = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId, format: 'json' } }, exec);
    assert.equal(jsonStatus.view.selectedCase.counts.evidence, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.tests, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.councils, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.clarifications, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.incidents, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.archives, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.designs, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.reflections, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.plans, 1);
    assert.equal(jsonStatus.view.selectedCase.counts.reviews, 1);

    const close = await call(harness, 'weiyang_taihe', { op: 'path.close', args: {
      subject: 'delivery', outcome: 'delivered', summary: '结构与流程已完成；实机验收待用户介入',
      successResults: [
        { criterion: '工具全部注册', met: true, basis: 'registration smoke' },
        { criterion: '旧插件停用后调用成功', met: true, basis: 'package isolation tests；实机待用户复验' },
      ],
    } }, exec);
    assert.equal(close.ok, true, close.text);
    const closedView = await call(harness, 'weiyang_taihe', { op: 'path.status', args: { subject: 'delivery' } }, exec);
    assert.equal(closedView.ok, true);
    assert.match(closedView.text, /无开放场域/);
    assert.match(closedView.text, /最近收束/);

    const ledger = JSON.parse(readFileSync(ledgerPath(ws, 'lifecycle-session'), 'utf8'));
    assert.equal(ledger.version, 1);
    assert.equal(ledger.sessionId, 'lifecycle-session');
    assert.equal(Object.keys(ledger.cases).length, 1);
    assert.equal(Object.keys(ledger.clarifications).length, 1);
    assert.equal(Object.keys(ledger.incidents).length, 1);
    assert.equal(Object.keys(ledger.archives).length, 1);
    assert.equal(Object.keys(ledger.designs).length, 1);
    assert.equal(Object.values(ledger.designs)[0].bio.attribution.status, 'cannot-distinguish');
    assert.equal(Object.values(ledger.designs)[0].bio.mapping.length, 2);
    assert.equal(Object.values(ledger.designs)[0].bio.source.references[0], '合成生物来源说明 B-1');
    assert.match(Object.values(ledger.designs)[0].bio.source.organism, /普通翠鸟.*Alcedo atthis.*合成验收样例/);
    assert.equal(Object.values(ledger.designs)[0].bio.source.level, 'organism');
    assert.equal(Object.values(ledger.designs)[0].bio.source.feature, '楔形喙与入水姿态');
    assert.equal(Object.values(ledger.designs)[0].bio.source.evidenceStatus, 'literature');
    assert.match(Object.values(ledger.designs)[0].bio.function, /减少冲击与扰动/);
    assert.equal(Object.values(ledger.designs)[0].bio.mapping[0].from, '喙的楔形轮廓');
    assert.equal(Object.values(ledger.designs)[0].bio.mapping[0].to, '受电弓导流罩渐缩截面');
    assert.equal(Object.values(ledger.designs)[0].bio.mapping[0].relation, 'form');
    assert.equal(Object.values(ledger.designs)[0].bio.mismatch.length, 2);
    assert.match(Object.values(ledger.designs)[0].bio.claim, /合成声称/);
    assert.match(Object.values(ledger.designs)[0].bio.attribution.note, /未做非仿生基线对照/);
    assert.match(Object.values(ledger.designs)[0].tests[0].comparison, /非仿生基线/);
    assert.equal(Object.keys(ledger.requests).length, 0);
    assert.equal(ledger.paths.delivery.closedFields.length, 1);
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('requestId replays same payload, rejects same-key different payload, and leaves file untouched on failure', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const exec = execFor(ws, 'idem-session');
    const payload = { ...frameArgs(), requestId: 'same-key' };
    const first = await call(harness, 'weiyang_taihe', { op: 'frame', args: payload }, exec);
    assert.equal(first.ok, true, first.text);
    const file = ledgerPath(ws, 'idem-session');
    const hashAfterFirst = createHash('sha256').update(readFileSync(file)).digest('hex');
    const second = await call(harness, 'weiyang_taihe', { op: 'frame', args: payload }, exec);
    assert.equal(second.ok, true);
    assert.equal(second.replayed, true);
    assert.equal(second.caseId, first.caseId);
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), hashAfterFirst);
    const conflict = await call(harness, 'weiyang_taihe', { op: 'frame', args: { ...payload, title: '不同标题' } }, exec);
    assert.equal(conflict.ok, false);
    assert.equal(conflict.error, 'TAIHE_IDEMPOTENCY_CONFLICT');
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), hashAfterFirst);
    const state = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(Object.keys(state.cases).length, 1);
    assert.equal(Object.keys(state.requests).length, 1);
    assert.equal(state.requests['frame:same-key'].response.caseId, first.caseId);
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('pre-0.8 ledgers without optional maps stay readable and gain maps only on write', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const exec = execFor(ws, 'legacy-shape-session');
    const framed = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, exec);
    assert.equal(framed.ok, true, framed.text);
    const file = ledgerPath(ws, 'legacy-shape-session');
    const legacy = JSON.parse(readFileSync(file, 'utf8'));
    delete legacy.clarifications;
    delete legacy.incidents;
    delete legacy.archives;
    delete legacy.designs;
    writeFileSync(file, JSON.stringify(legacy), 'utf8');
    const before = readFileSync(file);

    const readOnly = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId: framed.caseId, format: 'json' } }, exec);
    assert.equal(readOnly.ok, true, readOnly.text);
    assert.equal(readOnly.view.selectedCase.counts.clarifications, 0);
    assert.equal(readOnly.view.selectedCase.counts.incidents, 0);
    assert.equal(readOnly.view.selectedCase.counts.archives, 0);
    assert.equal(readOnly.view.selectedCase.counts.designs, 0);
    assert.equal(readFileSync(file).equals(before), true, 'read must not rewrite the 0.4.x-shaped ledger');

    const clarified = await call(harness, 'weiyang_taihe', { op: 'clarify', args: clarifyArgs(framed.caseId) }, exec);
    assert.equal(clarified.ok, true, clarified.text);
    const upgraded = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(Object.keys(upgraded.clarifications).length, 1);
    assert.deepEqual(upgraded.incidents, {});
    assert.deepEqual(upgraded.archives, {});
    assert.deepEqual(upgraded.designs, {});

    // A 0.5.x ledger has clarifications but no incidents.
    delete upgraded.incidents;
    delete upgraded.archives;
    delete upgraded.designs;
    writeFileSync(file, JSON.stringify(upgraded), 'utf8');
    const before05 = readFileSync(file);
    const readOnly05 = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId: framed.caseId, format: 'json' } }, exec);
    assert.equal(readOnly05.ok, true, readOnly05.text);
    assert.equal(readOnly05.view.selectedCase.counts.clarifications, 1);
    assert.equal(readOnly05.view.selectedCase.counts.incidents, 0);
    assert.equal(readOnly05.view.selectedCase.counts.archives, 0);
    assert.equal(readOnly05.view.selectedCase.counts.designs, 0);
    assert.equal(readFileSync(file).equals(before05), true, 'read must not rewrite the 0.5.x-shaped ledger');
    const recorded = await call(harness, 'weiyang_taihe', { op: 'incident', args: incidentArgs(framed.caseId) }, exec);
    assert.equal(recorded.ok, true, recorded.text);
    const upgraded06 = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(Object.keys(upgraded06.incidents).length, 1);
    assert.equal(Object.keys(upgraded06.clarifications).length, 1);
    assert.deepEqual(upgraded06.archives, {});
    assert.deepEqual(upgraded06.designs, {});

    // A 0.6.x ledger has incidents but no archives.
    delete upgraded06.archives;
    delete upgraded06.designs;
    writeFileSync(file, JSON.stringify(upgraded06), 'utf8');
    const before06 = readFileSync(file);
    const readOnly06 = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId: framed.caseId, format: 'json' } }, exec);
    assert.equal(readOnly06.ok, true, readOnly06.text);
    assert.equal(readOnly06.view.selectedCase.counts.archives, 0);
    assert.equal(readOnly06.view.selectedCase.counts.incidents, 1);
    assert.equal(readOnly06.view.selectedCase.counts.designs, 0);
    assert.equal(readFileSync(file).equals(before06), true, 'read must not rewrite the 0.6.x-shaped ledger');
    const archived = await call(harness, 'weiyang_taihe', { op: 'archive', args: archiveArgs(framed.caseId) }, exec);
    assert.equal(archived.ok, true, archived.text);
    const upgraded07 = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(Object.keys(upgraded07.archives).length, 1);
    assert.equal(Object.keys(upgraded07.incidents).length, 1);
    assert.equal(Object.keys(upgraded07.clarifications).length, 1);
    assert.deepEqual(upgraded07.designs, {});

    // A 0.7.x ledger has archives but no designs.
    delete upgraded07.designs;
    writeFileSync(file, JSON.stringify(upgraded07), 'utf8');
    const before07 = readFileSync(file);
    const readOnly07 = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId: framed.caseId, format: 'json' } }, exec);
    assert.equal(readOnly07.ok, true, readOnly07.text);
    assert.equal(readOnly07.view.selectedCase.counts.designs, 0);
    assert.equal(readOnly07.view.selectedCase.counts.archives, 1);
    assert.equal(readFileSync(file).equals(before07), true, 'read must not rewrite the 0.7.x-shaped ledger');
    const designed = await call(harness, 'weiyang_taihe', { op: 'design', args: designArgs(framed.caseId) }, exec);
    assert.equal(designed.ok, true, designed.text);
    const upgraded08 = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(Object.keys(upgraded08.designs).length, 1);
    assert.equal(Object.keys(upgraded08.archives).length, 1);
    assert.equal(Object.keys(upgraded08.incidents).length, 1);
    assert.equal(Object.keys(upgraded08.clarifications).length, 1);
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('argument failures are reported before any directory is created; unknown ops/fields are rejected', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const exec = execFor(ws, 'bad-input');
    const missing = await call(harness, 'weiyang_taihe', { op: 'frame', args: { title: 'only title' } }, exec);
    assert.equal(missing.ok, false);
    assert.equal(missing.error, 'TAIHE_INVALID_INPUT');
    assert.ok(missing.missing.includes('question'));
    assert.equal(existsSync(join(ws, '.dsh')), false);
    const unknownOp = await call(harness, 'weiyang_taihe', { op: 'teleport', args: {} }, exec);
    assert.equal(unknownOp.ok, false);
    const unknownField = await call(harness, 'weiyang_taihe', { op: 'map', extra: 1 }, exec);
    assert.equal(unknownField.error, 'TAIHE_INVALID_INPUT');
    const noSession = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, {});
    assert.equal(noSession.error, 'TAIHE_NO_SESSION');
    const noWorkspace = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, { agent: { id: 's', session: { id: 's', header: {} } } });
    assert.equal(noWorkspace.error, 'TAIHE_NO_WORKSPACE');
    assert.equal(existsSync(join(ws, '.dsh')), false);
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('corrupt ledger is refused and left unchanged; read-only status does not create directories', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const sessionId = 'corrupt-session';
    const file = ledgerPath(ws, sessionId);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{not json', 'utf8');
    const exec = execFor(ws, sessionId);
    const status = await call(harness, 'weiyang_taihe', { op: 'status' }, exec);
    assert.equal(status.ok, false);
    assert.equal(status.error, 'TAIHE_LEDGER_READ_FAILED');
    assert.equal(readFileSync(file, 'utf8'), '{not json');
    const write = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, exec);
    assert.equal(write.ok, false);
    assert.equal(write.error, 'TAIHE_LEDGER_READ_FAILED');
    assert.equal(readFileSync(file, 'utf8'), '{not json');

    const missingMapSession = 'missing-map-session';
    const exec2 = execFor(ws, missingMapSession);
    const framed = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, exec2);
    assert.equal(framed.ok, true, framed.text);
    const mapFile = ledgerPath(ws, missingMapSession);
    const broken = JSON.parse(readFileSync(mapFile, 'utf8'));
    delete broken.evidence;
    writeFileSync(mapFile, JSON.stringify(broken), 'utf8');
    const before = readFileSync(mapFile);
    const readBroken = await call(harness, 'weiyang_taihe', { op: 'status', args: { caseId: framed.caseId } }, exec2);
    assert.equal(readBroken.ok, false);
    assert.equal(readBroken.error, 'TAIHE_LEDGER_READ_FAILED');
    const writeBroken = await call(harness, 'weiyang_taihe', { op: 'clarify', args: clarifyArgs(framed.caseId) }, exec2);
    assert.equal(writeBroken.ok, false);
    assert.equal(writeBroken.error, 'TAIHE_LEDGER_READ_FAILED');
    assert.equal(readFileSync(mapFile).equals(before), true);
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('ledger symlink/junction is refused without writing outside the workspace', async () => {
  const ws = makeWorkspace();
  const outside = makeWorkspace();
  const harness = makeHarness();
  try {
    mkdirSync(join(ws, '.dsh'), { recursive: true });
    try {
      symlinkSync(outside, join(ws, '.dsh', 'taihe'), 'junction');
    } catch (error) {
      if (error && ['EPERM', 'EACCES', 'UNKNOWN'].includes(error.code)) return; // Host does not allow junction creation.
      throw error;
    }
    const result = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, execFor(ws, 'link-session'));
    assert.equal(result.ok, false);
    assert.equal(result.error, 'TAIHE_LEDGER_UNSAFE_PATH');
    assert.deepEqual(await import('node:fs').then((fs) => fs.readdirSync(outside)), []);
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('fallback ledger is read-only visible, promoted on next write, and diverged copies conflict', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  const sessionId = `fallback-${Date.now()}`;
  let fallback = null;
  try {
    const exec = execFor(ws, sessionId);
    const created = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, exec);
    assert.equal(created.ok, true);
    const primary = ledgerPath(ws, sessionId);
    fallback = fallbackPath(ws, sessionId);
    mkdirSync(dirname(fallback), { recursive: true });
    renameSync(primary, fallback);
    assert.equal(existsSync(primary), false);

    const status = await call(harness, 'weiyang_taihe', { op: 'status' }, exec);
    assert.equal(status.ok, true);
    assert.equal(status.view.totals.cases, 1);
    assert.equal(status.storage.fallback, true);
    assert.equal(existsSync(primary), false);
    const next = await call(harness, 'weiyang_taihe', { op: 'evidence', args: evidenceArgs(created.caseId) }, exec);
    assert.equal(next.ok, true, next.text);
    assert.equal(existsSync(primary), true);
    assert.equal(existsSync(fallback), false);
    assert.equal(Object.keys(JSON.parse(readFileSync(primary, 'utf8')).cases).length, 1);

    // Make independent changes on both copies, then check that neither is silently chosen.
    const base = JSON.parse(readFileSync(primary, 'utf8'));
    const withFallbackExtra = structuredClone(base);
    withFallbackExtra.order += 5;
    withFallbackExtra.cases['case-fallback-only'] = { ...withFallbackExtra.cases[created.caseId], id: 'case-fallback-only', title: 'fallback only', order: withFallbackExtra.order };
    const withPrimaryExtra = structuredClone(base);
    withPrimaryExtra.order += 7;
    withPrimaryExtra.cases['case-primary-only'] = { ...withPrimaryExtra.cases[created.caseId], id: 'case-primary-only', title: 'primary only', order: withPrimaryExtra.order };
    mkdirSync(dirname(fallback), { recursive: true });
    writeFileSync(fallback, JSON.stringify(withFallbackExtra, null, 2), 'utf8');
    writeFileSync(primary, JSON.stringify(withPrimaryExtra, null, 2), 'utf8');
    const primaryBefore = readFileSync(primary, 'utf8');
    const primaryAdd = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs({ title: 'diverged write' }) }, exec);
    assert.equal(primaryAdd.ok, false);
    assert.equal(primaryAdd.error, 'TAIHE_LEDGER_CONFLICT');
    const conflictStatus = await call(harness, 'weiyang_taihe', { op: 'status' }, exec);
    assert.equal(conflictStatus.ok, false);
    assert.equal(conflictStatus.error, 'TAIHE_LEDGER_CONFLICT');
    assert.equal(readFileSync(fallback, 'utf8'), JSON.stringify(withFallbackExtra, null, 2));
    assert.equal(readFileSync(primary, 'utf8'), primaryBefore);
    harness.dispose();
  } finally {
    harness.dispose();
    if (fallback && existsSync(fallback)) rmSync(fallback, { force: true });
    rmSync(ws, { recursive: true, force: true });
  }
});

test('in-process concurrent same-request writes serialize to one record and one replay', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const exec = execFor(ws, 'concurrent-session');
    const payload = { ...frameArgs(), requestId: 'concurrent-key' };
    const [a, b] = await Promise.all([
      call(harness, 'weiyang_taihe', { op: 'frame', args: payload }, exec),
      call(harness, 'weiyang_taihe', { op: 'frame', args: payload }, exec),
    ]);
    assert.equal(a.ok, true, a.text);
    assert.equal(b.ok, true, b.text);
    assert.equal([a.replayed, b.replayed].filter(Boolean).length, 1);
    const state = JSON.parse(readFileSync(ledgerPath(ws, 'concurrent-session'), 'utf8'));
    assert.equal(Object.keys(state.cases).length, 1);
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('cross-process writes serialize and preserve all records with unique order', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const sessionId = 'cross-process';
    const startAt = Date.now() + 400;
    const runWorker = (index) => new Promise((resolvePromise, rejectPromise) => {
      const child = spawn(process.execPath, [WORKER, ws, sessionId, `req-${index}`, `并发案卷 ${index}`, String(startAt)], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      child.stdout.on('data', (chunk) => { out += chunk; });
      child.stderr.on('data', (chunk) => { err += chunk; });
      child.on('error', rejectPromise);
      child.on('close', (code) => {
        if (code !== 0) return rejectPromise(new Error(`worker ${index} exited ${code}: ${err}`));
        try { resolvePromise(JSON.parse(out.trim().split(/\r?\n/).pop())); } catch (error) { rejectPromise(new Error(`worker ${index} bad output: ${out} ${err}`)); }
      });
    });
    const results = await Promise.all([0, 1, 2, 3].map(runWorker));
    assert.ok(results.every((entry) => entry.ok), JSON.stringify(results));
    assert.equal(new Set(results.map((entry) => entry.id)).size, 4);
    const state = JSON.parse(readFileSync(ledgerPath(ws, sessionId), 'utf8'));
    assert.equal(Object.keys(state.cases).length, 4);
    const orders = Object.values(state.cases).map((entry) => entry.order);
    assert.equal(new Set(orders).size, 4);
    assert.ok(orders.every((order) => Number.isInteger(order) && order >= 1));
    harness.dispose();
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});

test('status can read a legacy Taihe session ledger read-only via legacySessionId', async () => {
  const ws = makeWorkspace();
  const harness = makeHarness();
  try {
    const legacy = 'session-legacy-a';
    const reader = 'session-reader-b';
    const created = await call(harness, 'weiyang_taihe', { op: 'frame', args: frameArgs() }, execFor(ws, legacy));
    assert.equal(created.ok, true, created.text);
    assert.equal(existsSync(ledgerPath(ws, reader)), false);
    const read = await call(harness, 'weiyang_taihe', { op: 'status', args: { legacySessionId: legacy, caseId: created.caseId, format: 'json' } }, execFor(ws, reader));
    assert.equal(read.ok, true, read.text);
    assert.equal(read.legacySessionId, legacy);
    assert.equal(read.readOnlyLegacy, true);
    assert.match(read.text, /统一插件是否真的减少工具与提示重叠/);
    assert.equal(read.view.sessionId, legacy);
    assert.equal(existsSync(ledgerPath(ws, reader)), false);
    const missing = await call(harness, 'weiyang_taihe', { op: 'status', args: { legacySessionId: 'session-legacy-missing' } }, execFor(ws, reader));
    assert.equal(missing.ok, false);
    assert.equal(missing.error, 'TAIHE_LEGACY_NOT_FOUND');
    assert.equal(existsSync(ledgerPath(ws, reader)), false);
  } finally {
    harness.dispose();
    rmSync(ws, { recursive: true, force: true });
  }
});
