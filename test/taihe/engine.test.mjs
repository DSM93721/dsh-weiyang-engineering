import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyOp,
  buildStatusView,
  computeHandoffStatus,
  computeProposalStatus,
  initialState,
  mapView,
  normalizeState,
  renderMap,
  renderStatus,
} from '../../lib/taihe/engine.js';
import { findSecretLike } from '../../lib/taihe/core.js';
import {
  archiveArgs,
  auditArgs,
  bioArgs,
  clarifyArgs,
  councilArgs,
  deliveryAuditChecks,
  designArgs,
  evidenceArgs,
  exceptionArgs,
  frameArgs,
  incidentArgs,
  inferenceArgs,
  pathOpenArgs,
  pathProposeArgs,
  planArgs,
  repairArgs,
  reviewArgs,
  selfReflectArgs,
} from './fixtures.mjs';

const AT = '2026-12-30T00:00:00.000Z';

function machine(sessionId = 'session-engine') {
  let state = initialState(sessionId);
  let seq = 0;
  const run = (op, args, options = {}) => applyOp(state, op, args, {
    at: options.at || AT,
    id: options.id || `${op.replace(/\W+/g, '-')}-${++seq}`,
  });
  const ok = (op, args, options) => {
    const result = run(op, args, options);
    assert.equal(result.ok, true, `${op} should pass: ${result.error || ''} ${result.text || ''}`);
    state = result.state;
    return result;
  };
  const fail = (op, args, error, options) => {
    const before = JSON.stringify(state);
    const result = run(op, args, options);
    assert.equal(result.ok, false, `${op} should fail: ${result.text || ''}`);
    assert.equal(result.error, error, result.text);
    assert.equal(JSON.stringify(state), before, 'failed op must not mutate input state');
    return result;
  };
  return { get state() { return state; }, run, ok, fail };
}

function withCase(m = machine(), overrides = {}) {
  const result = m.ok('frame', frameArgs(overrides));
  return { caseId: result.caseId, result };
}

test('frame: create, semantic-change revision, snapshot history, monotone requestKind', () => {
  const m = machine();
  const { caseId } = withCase(m);
  assert.match(caseId, /^frame-/);
  const before = structuredClone(m.state.cases[caseId]);
  const same = m.fail('frame', { ...frameArgs(), caseId, revisionReason: '无变化' }, 'TAIHE_INVALID_INPUT');
  assert.match(same.text, /没有任何语义变化/);
  const revised = m.ok('frame', { ...frameArgs({ title: '新标题' }), caseId, revisionReason: '更准确' });
  assert.equal(revised.record.title, '新标题');
  assert.equal(revised.record.revisions.length, 1);
  const { revisions: _removed, ...beforeWithoutHistory } = before;
  assert.deepEqual(revised.record.revisions[0].before, beforeWithoutHistory);
  assert.equal(revised.record.createdAt, AT);
  assert.ok(revised.record.order > before.order);

  m.fail('frame', frameArgs({ caseId: 'case-missing' }), 'TAIHE_CASE_NOT_FOUND');
  const missingReferral = m.fail('frame', frameArgs({ requestKind: 'personal_religious' }), 'TAIHE_INVALID_INPUT');
  assert.ok(missingReferral.missing.includes('referralTo'));
  const personal = m.ok('frame', frameArgs({ requestKind: 'crisis', referralTo: '当地紧急支持', referralNextStep: '立即联系专业人士' }));
  const downgrade = m.fail('frame', { ...frameArgs({ title: '改为一般' }), caseId: personal.caseId, revisionReason: '降级', requestKind: 'general' }, 'TAIHE_INVALID_INPUT');
  assert.match(downgrade.text, /不得降级/);
  const keep = m.ok('frame', { ...frameArgs({ title: '保持危机边界', referralTo: '当地紧急支持', referralNextStep: '立即联系专业人士' }), caseId: personal.caseId, revisionReason: '更新标题' });
  assert.equal(keep.record.requestKind, 'crisis');
});

test('frame: duplicate levels and repeated success criteria are rejected', () => {
  const m = machine();
  const args = frameArgs();
  args.levels[1].level = 'individual';
  m.fail('frame', args, 'TAIHE_INVALID_INPUT');
  const args2 = frameArgs({ successCriteria: ['同一判据', '同一判据'] });
  m.fail('frame', args2, 'TAIHE_INVALID_INPUT');
  const args3 = frameArgs();
  args3.successCriteria = [];
  const empty = m.fail('frame', args3, 'TAIHE_INVALID_INPUT');
  assert.match(empty.text, /successCriteria/);
});

test('evidence: established gate, tradition provenance, named grader, supersedes chain', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const weak = m.fail('evidence', evidenceArgs(caseId, { stance: 'established', claims: [{ claim: '二手转述', kind: 'testimony', source: '转引', access: 'secondary', check: 'single-source' }] }), 'TAIHE_GATE_BLOCKED');
  assert.match(weak.text, /established 被拒绝/);
  const strong = m.ok('evidence', evidenceArgs(caseId, { stance: 'established' }));
  assert.equal(strong.record.stance, 'established');

  const noProv = m.fail('evidence', evidenceArgs(caseId, { claims: [{ claim: '传述', kind: 'tradition', source: '集本A', access: 'direct', check: 'corroborated' }] }), 'TAIHE_INVALID_INPUT');
  assert.ok(noProv.missing.includes('provenance'));
  const baseProv = {
    collection: '示例集',
    locator: '卷1页2',
    route: ['A', 'B', '未知/未提供'],
    transmission: 'ahad',
    grading: 'sahih',
    gradedBy: 'Example Scholar',
    gradingLocator: '鉴评书 p.10',
  };
  const traditionClaim = [{ claim: '传述内容', kind: 'tradition', source: '示例集', access: 'direct', check: 'single-source' }];
  const selfGrader = m.fail('evidence', evidenceArgs(caseId, { claims: traditionClaim, provenance: { ...baseProv, gradedBy: 'Dr. AI' } }), 'TAIHE_INVALID_INPUT');
  assert.match(selfGrader.text, /gradedBy/);
  const okTradition = m.ok('evidence', evidenceArgs(caseId, { claims: traditionClaim, provenance: baseProv }));
  assert.equal(okTradition.record.provenance.route.length, 3);

  const noReason = m.fail('evidence', evidenceArgs(caseId, { supersedes: strong.evidenceId }), 'TAIHE_INVALID_INPUT');
  assert.ok(noReason.missing.includes('changeReason'));
  const pointMissing = m.fail('evidence', evidenceArgs(caseId, { supersedes: 'ev-nope', changeReason: '更新' }), 'TAIHE_TARGET_NOT_FOUND');
  assert.ok(pointMissing);
  const replacement = m.ok('evidence', evidenceArgs(caseId, { supersedes: strong.evidenceId, changeReason: '补充来源' }));
  assert.equal(m.state.evidence[strong.evidenceId].supersededBy, replacement.evidenceId);
  m.fail('evidence', evidenceArgs(caseId, { supersedes: strong.evidenceId, changeReason: '再次分叉' }), 'TAIHE_GATE_BLOCKED');
});

test('evidence: credential-like content is rejected without echo or state change', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const secret = 'api_key=abcdefgh12345678';
  const result = m.fail('evidence', evidenceArgs(caseId, { test: `请联系测试，${secret}` }), 'TAIHE_SENSITIVE_INPUT');
  assert.equal(result.text.includes(secret), false);
  assert.equal(JSON.stringify(m.state).includes(secret), false);
});

test('test: inference form diagnostics and dialectic targeting', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const valid = m.ok('test', inferenceArgs(caseId));
  assert.equal(valid.record.inference.wellFormed, true);
  assert.equal(valid.record.inference.counterexampleCount, 0);

  for (const mutate of [
    (args) => { args.inference.pakshadharmata = false; },
    (args) => { args.inference.sadhya = '此声'; },
    (args) => { args.inference.examples = [{ case: '反例', hasHetu: true, hasSadhya: false }]; },
    (args) => { args.inference.examples = [{ case: '无关例', hasHetu: true, hasSadhya: false }]; },
    (args) => { args.inference.examples = [{ case: '无见证', hasHetu: false, hasSadhya: true }]; },
  ]) {
    const args = inferenceArgs(caseId);
    mutate(args);
    m.fail('test', args, 'TAIHE_GATE_BLOCKED');
  }
  const noWitness = inferenceArgs(caseId);
  noWitness.inference.examples = [{ case: '无见证', hasHetu: false, hasSadhya: true }];
  const r = m.fail('test', noWitness, 'TAIHE_GATE_BLOCKED');
  assert.match(r.text, /no positive|witness/);

  const exp = m.ok('test', { caseId, kind: 'experiment', claim: '实验', falsifier: '出现 X', evidence: ['trial-1'], result: 'pass' });
  assert.equal(exp.record.result, 'pass');
  m.fail('test', { caseId, kind: 'experiment', claim: '无证据通过', falsifier: 'X', result: 'pass', evidence: [] }, 'TAIHE_GATE_BLOCKED');
  m.fail('test', { caseId, kind: 'experiment', claim: '反例却通过', falsifier: 'X', result: 'pass', evidence: ['trial'], counterexample: '已见反例' }, 'TAIHE_GATE_BLOCKED');

  m.fail('test', { caseId, kind: 'objection', claim: '无目标异议' }, 'TAIHE_INVALID_INPUT');
  m.fail('test', { caseId, kind: 'objection', claim: '指向不存在', targetId: 'nope' }, 'TAIHE_TARGET_NOT_FOUND');
  const objection = m.ok('test', { caseId, kind: 'objection', claim: '证据不足', speaker: 'alice', targetId: valid.testId });
  assert.equal(objection.record.distinctParticipant, true);
  const callersObjection = m.ok('test', { caseId, kind: 'objection', claim: '同标签自辩', targetId: valid.testId });
  assert.equal(callersObjection.record.distinctParticipant, false);
  const bob = m.ok('test', { caseId, kind: 'objection', claim: '另一异议', speaker: 'Bob', targetId: valid.testId });
  assert.equal(bob.record.distinctParticipant, true);
  const sameCase = m.ok('test', { caseId, kind: 'reply', claim: '回应', speaker: 'ALICE', targetId: objection.testId });
  assert.equal(sameCase.record.distinctParticipant, false, 'speaker comparison must be case-insensitive');
  m.fail('test', { caseId, kind: 'reply', claim: '不能直接回复证据', speaker: 'Bob', targetId: valid.testId }, 'TAIHE_INVALID_INPUT');
});

test('council: no vote fields, duplicate gates, dissent and twofold gates', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const ok = m.ok('council', councilArgs(caseId));
  assert.equal(ok.record.perspectives.length, 2);
  m.fail('council', { ...councilArgs(caseId), votes: { unified: 2 } }, 'TAIHE_INVALID_INPUT');

  const dupLens = councilArgs(caseId);
  dupLens.perspectives[1].lens = dupLens.perspectives[0].lens;
  m.fail('council', dupLens, 'TAIHE_INVALID_INPUT');
  const dupProposal = councilArgs(caseId);
  dupProposal.options[1].proposal = dupProposal.options[0].proposal;
  m.fail('council', dupProposal, 'TAIHE_INVALID_INPUT');

  const openDissent = councilArgs(caseId, { status: 'recommended' });
  openDissent.dissent[0].status = 'open';
  m.fail('council', openDissent, 'TAIHE_GATE_BLOCKED');
  const unresolved = councilArgs(caseId, { status: 'recommended' });
  const blocked = m.fail('council', unresolved, 'TAIHE_GATE_BLOCKED');
  assert.match(blocked.text, /overrideReason/);
  const overridden = m.ok('council', { ...unresolved, overrideReason: '已知风险，先小范围验证' });
  assert.equal(overridden.record.status, 'recommended');

  const positiveNoEvidence = councilArgs(caseId, {
    twofold: {
      individualMaterial: { assessment: 'positive', evidence: '工具减少' },
      individualSpiritual: { assessment: 'positive', evidence: '更清晰', gap: '' },
      collectiveMaterial: { assessment: 'unknown', gap: '未测协作成本' },
      collectiveSpiritual: { assessment: 'mixed', evidence: '透明提升', gap: '仍可能误用' },
    },
  });
  delete positiveNoEvidence.twofold.individualSpiritual.evidence;
  m.fail('council', positiveNoEvidence, 'TAIHE_INVALID_INPUT');
  const unknownNoGap = councilArgs(caseId, {
    twofold: {
      individualMaterial: { assessment: 'positive', evidence: '工具减少' },
      individualSpiritual: { assessment: 'positive', evidence: '更清晰' },
      collectiveMaterial: { assessment: 'unknown' },
      collectiveSpiritual: { assessment: 'mixed', evidence: '透明提升', gap: '仍可能误用' },
    },
  });
  m.fail('council', unknownNoGap, 'TAIHE_INVALID_INPUT');
  const goodTwofold = m.ok('council', councilArgs(caseId, {
    twofold: {
      individualMaterial: { assessment: 'positive', evidence: '工具减少' },
      individualSpiritual: { assessment: 'positive', evidence: '更清晰' },
      collectiveMaterial: { assessment: 'unknown', gap: '未测协作成本' },
      collectiveSpiritual: { assessment: 'mixed', evidence: '透明提升', gap: '仍可能误用' },
    },
  }));
  assert.equal(goodTwofold.record.twofold.collectiveMaterial.assessment, 'unknown');
});

test('clarify: rival senses, extensional tests, stakes and outcome-specific gates', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const adopted = m.ok('clarify', clarifyArgs(caseId));
  assert.equal(adopted.record.outcome, 'adopt');
  assert.equal(adopted.record.chosen, '来源可回查');
  assert.equal(adopted.record.senses.length, 2);
  assert.match(adopted.text, /不证明词义或事物本质已定/);

  const duplicateMark = clarifyArgs(caseId);
  duplicateMark.senses[1].mark = duplicateMark.senses[0].mark;
  m.fail('clarify', duplicateMark, 'TAIHE_INVALID_INPUT');

  const duplicateLabel = clarifyArgs(caseId);
  duplicateLabel.senses[1].label = ' 来源可回查 ';
  m.fail('clarify', duplicateLabel, 'TAIHE_INVALID_INPUT');

  m.fail('clarify', clarifyArgs(caseId, { chosen: '不存在的义项' }), 'TAIHE_INVALID_INPUT');
  const noChosen = clarifyArgs(caseId);
  delete noChosen.chosen;
  const missingChosen = m.fail('clarify', noChosen, 'TAIHE_INVALID_INPUT');
  assert.ok(missingChosen.missing.includes('chosen'));
  const noJustification = clarifyArgs(caseId);
  delete noJustification.justification;
  m.fail('clarify', noJustification, 'TAIHE_INVALID_INPUT');

  const distinguishArgs = clarifyArgs(caseId, {
    outcome: 'distinguish',
    justification: '两种强度在发布场景都要用，混用会造成过度承诺',
    disambiguation: '只做可复核性声明时用“来源可回查”；涉及高风险行动时用“可据以行动的高置信”',
  });
  delete distinguishArgs.chosen;
  const distinguish = m.ok('clarify', distinguishArgs);
  assert.equal(distinguish.record.disambiguation.length > 0, true);
  assert.equal(distinguish.record.chosen, undefined);
  const noDisambiguation = clarifyArgs(caseId, { outcome: 'distinguish' });
  delete noDisambiguation.chosen;
  delete noDisambiguation.disambiguation;
  m.fail('clarify', noDisambiguation, 'TAIHE_INVALID_INPUT');

  const suspendArgs = clarifyArgs(caseId, {
    outcome: 'suspend',
    missing: '缺少读者群体对“高置信”的实际使用调查，也缺少误用代价数据',
  });
  delete suspendArgs.chosen;
  delete suspendArgs.justification;
  const suspend = m.ok('clarify', suspendArgs);
  assert.equal(suspend.record.missing.length > 0, true);
  const noMissing = clarifyArgs(caseId, { outcome: 'suspend' });
  delete noMissing.chosen;
  delete noMissing.justification;
  m.fail('clarify', noMissing, 'TAIHE_INVALID_INPUT');
  const suspendWithJustification = clarifyArgs(caseId, { outcome: 'suspend', missing: '缺用法调查', justification: '不应接受' });
  delete suspendWithJustification.chosen;
  m.fail('clarify', suspendWithJustification, 'TAIHE_INVALID_INPUT');
  const suspendWithChosen = clarifyArgs(caseId, { outcome: 'suspend', missing: '缺用法调查' });
  m.fail('clarify', suspendWithChosen, 'TAIHE_INVALID_INPUT');
  m.fail('clarify', clarifyArgs(caseId, { outcome: 'distinguish', disambiguation: '语境规则', missing: '不应出现' }), 'TAIHE_INVALID_INPUT');
  m.fail('clarify', clarifyArgs(caseId, { outcome: 'adopt', missing: '不应出现' }), 'TAIHE_INVALID_INPUT');
  m.fail('clarify', clarifyArgs(caseId, { outcome: 'adopt', disambiguation: '不应出现' }), 'TAIHE_INVALID_INPUT');
  m.fail('clarify', clarifyArgs(caseId, { senses: clarifyArgs(caseId).senses.slice(0, 1) }), 'TAIHE_INVALID_INPUT');
  m.fail('clarify', clarifyArgs(caseId, { cost: ' ' }), 'TAIHE_INVALID_INPUT');
  m.fail('clarify', clarifyArgs(caseId, { cost: '\u200b' }), 'TAIHE_INVALID_INPUT');
  m.fail('clarify', clarifyArgs(caseId, { justification: '\u200b' }), 'TAIHE_INVALID_INPUT');

  const view = buildStatusView(m.state, { caseId });
  assert.equal(view.selectedCase.counts.clarifications, 3);
  assert.match(renderStatus(view), /clarify/);
});

test('incident: staged records, closure gate, supersedes and case views', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const openArgs = incidentArgs(caseId, { status: 'open' });
  delete openArgs.contributingFactors;
  delete openArgs.correctiveActions;
  delete openArgs.whatWorked;
  const open = m.ok('incident', openArgs);
  assert.equal(open.record.status, 'open');
  assert.equal(open.record.contributingFactors, undefined);
  assert.equal(open.record.correctiveActions, undefined);

  const { contributingFactors: _f1, ...noFactors } = incidentArgs(caseId);
  const noFactorsResult = m.fail('incident', noFactors, 'TAIHE_INVALID_INPUT');
  assert.match(noFactorsResult.text, /contributingFactors/);
  const { correctiveActions: _a1, ...noActions } = incidentArgs(caseId);
  m.fail('incident', noActions, 'TAIHE_INVALID_INPUT');
  const { whatWorked: _w1, ...noWhatWorked } = incidentArgs(caseId);
  m.fail('incident', noWhatWorked, 'TAIHE_INVALID_INPUT');
  const noVerification = incidentArgs(caseId);
  delete noVerification.correctiveActions[0].verificationEvidence;
  const missingVerification = m.fail('incident', noVerification, 'TAIHE_INVALID_INPUT');
  assert.match(missingVerification.text, /verificationEvidence/);

  const duplicateFactor = incidentArgs(caseId);
  duplicateFactor.contributingFactors.push({ factor: '  缓存失效与发布切换之间没有显式版本屏障 ', evidence: '重复因素' });
  m.fail('incident', duplicateFactor, 'TAIHE_INVALID_INPUT');
  const invisibleEvidence = m.fail('incident', incidentArgs(caseId, { evidence: ['\u200B'] }), 'TAIHE_INVALID_INPUT');
  assert.match(invisibleEvidence.text, /evidence/);
  for (const invisible of ['\u200E', '\uFE0F', '\u00AD', '\u034F', '\u3164', '\u2800', '\u00A8']) {
    m.fail('incident', incidentArgs(caseId, { evidence: [invisible] }), 'TAIHE_INVALID_INPUT');
  }
  m.fail('incident', incidentArgs(caseId, { whatWorked: '\u200E' }), 'TAIHE_INVALID_INPUT');
  const invisibleVerification = incidentArgs(caseId);
  invisibleVerification.correctiveActions[0].verificationEvidence = '\u200E';
  m.fail('incident', invisibleVerification, 'TAIHE_INVALID_INPUT');
  m.fail('incident', incidentArgs(caseId, { event: '\u034F' }), 'TAIHE_INVALID_INPUT');
  const secondMissing = incidentArgs(caseId);
  secondMissing.correctiveActions.push({ action: '补充自动提示', owner: 'lead', due: '下次演练', verification: '演练中旧缓存被自动提示' });
  const secondMissingResult = m.fail('incident', secondMissing, 'TAIHE_INVALID_INPUT');
  assert.match(secondMissingResult.text, /缺少索引：1/);
  const duplicateAction = incidentArgs(caseId);
  duplicateAction.correctiveActions.push({ ...duplicateAction.correctiveActions[0], action: ` ${duplicateAction.correctiveActions[0].action} ` });
  m.fail('incident', duplicateAction, 'TAIHE_INVALID_INPUT');

  const closed = m.ok('incident', incidentArgs(caseId));
  assert.equal(closed.record.status, 'closed-reported');
  assert.equal(closed.record.correctiveActions[0].verificationEvidence.length > 0, true);

  const noReason = m.fail('incident', incidentArgs(caseId, { supersedes: closed.incidentId }), 'TAIHE_INVALID_INPUT');
  assert.match(noReason.text, /changeReason/);
  m.fail('incident', incidentArgs(caseId, { changeReason: '无来源的修改理由' }), 'TAIHE_INVALID_INPUT');
  m.fail('incident', incidentArgs(caseId, { supersedes: 'incident-missing', changeReason: '续接不存在的记录' }), 'TAIHE_TARGET_NOT_FOUND');
  const other = withCase(m);
  m.fail('incident', incidentArgs(other.caseId, { supersedes: closed.incidentId, changeReason: '跨案卷延续' }), 'TAIHE_INVALID_INPUT');

  const followUpArgs = incidentArgs(caseId, {
    status: 'investigating',
    supersedes: closed.incidentId,
    changeReason: '复盘后发现版本屏障可能被手工清缓存绕过，重新打开调查',
  });
  delete followUpArgs.correctiveActions;
  delete followUpArgs.whatWorked;
  const followUp = m.ok('incident', followUpArgs);
  assert.equal(m.state.incidents[closed.incidentId].supersededBy, followUp.incidentId);
  const branch = m.fail('incident', incidentArgs(caseId, { supersedes: closed.incidentId, changeReason: '再次分叉' }), 'TAIHE_GATE_BLOCKED');
  assert.match(branch.text, /不能再次分叉/);

  const replyToIncident = m.fail('test', {
    caseId,
    kind: 'reply',
    claim: '对事件记录的回应不能绕过 objection 闸门',
    speaker: 'reviewer',
    targetId: closed.incidentId,
  }, 'TAIHE_INVALID_INPUT');
  assert.match(replyToIncident.text, /objection/);
  const objectionToIncident = m.ok('test', {
    caseId,
    kind: 'objection',
    claim: '事件记录没有说明复核独立于操作者',
    speaker: 'reviewer',
    targetId: closed.incidentId,
  });
  assert.equal(objectionToIncident.record.distinctParticipant, false);
  assert.equal('targetSpeaker' in objectionToIncident.record, false);

  const view = buildStatusView(m.state, { caseId });
  assert.equal(view.selectedCase.counts.incidents, 3);
  const rendered = renderStatus(view);
  assert.match(rendered, /incidents 3/);
  assert.match(rendered, /incident .*eventKind=near_miss，status=closed-reported/);
  assert.match(rendered, /supersededBy=/);
  assert.match(rendered, /supersedes=.*changeReason=复盘后/);

  const repaired = m.ok('reflect', repairArgs(caseId, { earlierRecordId: closed.incidentId }));
  assert.equal(repaired.record.earlierRecordId, closed.incidentId);
  const mitigatedArgs = incidentArgs(caseId, { status: 'mitigated' });
  delete mitigatedArgs.contributingFactors;
  delete mitigatedArgs.correctiveActions;
  delete mitigatedArgs.whatWorked;
  const mitigated = m.ok('incident', mitigatedArgs);
  assert.equal(mitigated.record.status, 'mitigated');
});

test('archive: layer separation, rival explanations, discriminating tests, supersedes and views', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const made = m.ok('archive', archiveArgs(caseId));
  assert.match(made.archiveId, /^archive-/);
  assert.equal(made.record.kind, 'archive');
  assert.equal(made.record.traceKind, 'cipher');
  assert.equal(made.record.layers.length, 6);
  assert.deepEqual(made.record.layers.map((entry) => entry.layer), ['object', 'custody', 'transcription', 'translation', 'decipherment', 'interpretation']);
  assert.equal(made.record.rivalExplanations.length, 3);
  assert.equal(made.record.tests[0].ifClaim === made.record.tests[0].ifRival, false);

  const noInterpretation = archiveArgs(caseId);
  noInterpretation.layers = noInterpretation.layers.filter((entry) => entry.layer !== 'interpretation');
  m.fail('archive', noInterpretation, 'TAIHE_INVALID_INPUT');
  const onlyInterpretation = archiveArgs(caseId, { layers: [{ layer: 'interpretation', state: 'contested', note: '只有解释' }, { layer: 'interpretation', state: 'reported', note: '重复解释' }] });
  m.fail('archive', onlyInterpretation, 'TAIHE_INVALID_INPUT');

  const duplicateLayer = archiveArgs(caseId);
  duplicateLayer.layers.push({ layer: 'object', state: 'direct', note: '重复的实物层' });
  m.fail('archive', duplicateLayer, 'TAIHE_INVALID_INPUT');

  const nonDiscriminating = archiveArgs(caseId);
  nonDiscriminating.tests[0].ifRival = nonDiscriminating.tests[0].ifClaim;
  const nonDiscriminatingResult = m.fail('archive', nonDiscriminating, 'TAIHE_INVALID_INPUT');
  assert.match(nonDiscriminatingResult.text, /不能区分/);

  const duplicateRival = archiveArgs(caseId);
  duplicateRival.rivalExplanations.push('普通账簿而非密文');
  m.fail('archive', duplicateRival, 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, {
    claim: 'This is a ledger.',
    rivalExplanations: ['  THIS   is a ledger. '],
  }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, { rivalExplanations: ['伪造', '\u200B 伪造'] }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, { rivalExplanations: ['\u0301'] }), 'TAIHE_INVALID_INPUT');
  const zeroWidthTests = archiveArgs(caseId);
  zeroWidthTests.tests = [{ test: '测试', ifClaim: '\u200B 甲', ifRival: '甲' }];
  m.fail('archive', zeroWidthTests, 'TAIHE_INVALID_INPUT');
  const markOnlyTest = archiveArgs(caseId);
  markOnlyTest.tests = [{ test: '测试', ifClaim: '甲', ifRival: '\u0301' }];
  m.fail('archive', markOnlyTest, 'TAIHE_INVALID_INPUT');
  const duplicateTest = archiveArgs(caseId);
  duplicateTest.tests.push({ ...duplicateTest.tests[0], ifClaim: '另一结果', ifRival: '另一个结果' });
  m.fail('archive', duplicateTest, 'TAIHE_INVALID_INPUT');
  const duplicateReference = archiveArgs(caseId);
  duplicateReference.references.push(' 独立复核任务清单 ');
  m.fail('archive', duplicateReference, 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, { references: ['目录', '\u200B 目录'] }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, { references: ['\u0301'] }), 'TAIHE_INVALID_INPUT');

  const noUseLimit = archiveArgs(caseId, { useLimit: '\u200E' });
  m.fail('archive', noUseLimit, 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, {
    access: 'original',
    layers: [
      { layer: 'object', state: 'missing', note: '声称看过原件，但实物层缺失' },
      { layer: 'interpretation', state: 'contested', note: '两种解释' },
    ],
  }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, {
    access: 'rumor',
    layers: [
      { layer: 'object', state: 'direct', note: '传闻却声称直接看过' },
      { layer: 'interpretation', state: 'contested', note: '两种解释' },
    ],
  }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, {
    layers: [{ layer: 'interpretation', state: 'contested', note: '只有解释层' }],
  }), 'TAIHE_INVALID_INPUT');
  const tooManyLayers = archiveArgs(caseId);
  tooManyLayers.layers.push({ layer: 'object', state: 'direct', note: '超过上限' });
  m.fail('archive', tooManyLayers, 'TAIHE_INVALID_INPUT');

  m.fail('archive', archiveArgs(caseId, { supersedes: made.archiveId }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, { changeReason: '无来源的理由' }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, { changeReason: '   ' }), 'TAIHE_INVALID_INPUT');
  m.fail('archive', archiveArgs(caseId, { supersedes: 'archive-missing', changeReason: '续接不存在记录' }), 'TAIHE_TARGET_NOT_FOUND');
  const other = withCase(m);
  m.fail('archive', archiveArgs(other.caseId, { supersedes: made.archiveId, changeReason: '跨案卷' }), 'TAIHE_INVALID_INPUT');
  const updated = m.ok('archive', archiveArgs(caseId, {
    supersedes: made.archiveId,
    changeReason: '获得独立转写与新的馆藏来源记录',
  }));
  assert.equal(m.state.archives[made.archiveId].supersededBy, updated.archiveId);
  const third = m.ok('archive', archiveArgs(caseId, {
    supersedes: updated.archiveId,
    changeReason: '再次复核转写，保留第二版为历史记录',
  }));
  assert.equal(m.state.archives[made.archiveId].supersededBy, updated.archiveId);
  assert.equal(m.state.archives[updated.archiveId].supersededBy, third.archiveId);
  const branch = m.fail('archive', archiveArgs(caseId, { supersedes: made.archiveId, changeReason: '再次分叉' }), 'TAIHE_GATE_BLOCKED');
  assert.match(branch.text, /不能再次分叉/);

  const minimal = m.ok('archive', archiveArgs(other.caseId, {
    access: 'original',
    layers: [
      { layer: 'object', state: 'direct', note: '已核对原件' },
      { layer: 'interpretation', state: 'contested', note: '两种解释' },
    ],
    references: [],
  }));
  assert.equal(minimal.record.layers.length, 2);

  const objection = m.ok('test', {
    caseId,
    kind: 'objection',
    claim: '馆藏来源缺口仍未解释',
    speaker: 'archivist',
    targetId: updated.archiveId,
  });
  assert.equal(objection.record.distinctParticipant, false);
  const replyToArchive = m.fail('test', {
    caseId,
    kind: 'reply',
    claim: '不能直接回复非 objection 的档案记录',
    speaker: 'reviewer',
    targetId: third.archiveId,
  }, 'TAIHE_INVALID_INPUT');
  assert.match(replyToArchive.text, /objection/);
  const repaired = m.ok('reflect', repairArgs(caseId, { earlierRecordId: updated.archiveId }));
  assert.equal(repaired.record.earlierRecordId, updated.archiveId);

  const view = buildStatusView(m.state, { caseId });
  assert.equal(view.selectedCase.counts.archives, 3);
  assert.equal(view.totals.archives, 4);
  const rendered = renderStatus(view);
  assert.match(rendered, /archives 3/);
  assert.match(rendered, /archive .*traceKind=cipher/);
  assert.match(rendered, /supersededBy=/);

  // Combining marks are identity-bearing in many scripts; normalization must
  // not collapse distinct labels such as Devanagari vowel signs.
  const marksCase = withCase(m);
  const marks = m.ok('archive', archiveArgs(marksCase.caseId, { claim: 'कि', rivalExplanations: ['क'] }));
  assert.equal(marks.record.claim, 'कि');
  assert.equal(marks.record.rivalExplanations[0], 'क');
});

test('design: constraints, maintenance, stage gates, supersedes and views', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const made = m.ok('design', designArgs(caseId));
  assert.match(made.designId, /^design-/);
  assert.equal(made.record.kind, 'design');
  assert.equal(made.record.traceKind, 'tool');
  assert.equal(made.record.status, 'prototype');
  assert.equal(made.record.constraints.length, 3);
  assert.equal(made.record.resources.length, 3);
  assert.equal(made.record.skills.length, 3);
  assert.equal(made.record.failureModes.length, 3);
  assert.equal(made.record.conditions.length, 3);
  assert.equal(made.record.rivals.length, 3);
  assert.equal(made.record.tests.length, 2);
  assert.match(made.record.maintenance, /密封|轴承/);
  assert.match(made.record.maintenancePlan.owner, /维修员/);
  assert.equal(made.record.maintenancePlan.spares.length, 3);
  assert.match(made.record.maintenancePlan.interval, /每季|雨季/);
  assert.match(made.record.maintenancePlan.detection, /流量|渗漏/);
  assert.match(made.record.salvage, /维修技能/);

  m.fail('design', designArgs(caseId, { maintenance: '\u200E' }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { salvage: '\u200E' }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { useLimit: '\u200E' }), 'TAIHE_INVALID_INPUT');
  const duplicateConstraint = designArgs(caseId);
  duplicateConstraint.constraints.push(' 无稳定电网 ');
  m.fail('design', duplicateConstraint, 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { rivals: ['电动水泵加光伏板与电池', '\u200B 电动水泵加光伏板与电池'] }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { skills: ['本地铁匠', '\u200B 本地铁匠'] }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { failureModes: ['\u200B'] }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    constraints: Array.from({ length: 13 }, (_, index) => `约束 ${index}`),
  }), 'TAIHE_INVALID_INPUT');
  const leaked = m.fail('design', designArgs(caseId, { maintenance: 'api_key=abcdefgh12345678' }), 'TAIHE_SENSITIVE_INPUT');
  assert.equal(leaked.text.includes('abcdefgh12345678'), false);
  const planBase = designArgs(caseId).maintenancePlan;
  m.fail('design', designArgs(caseId, { maintenancePlan: { ...planBase, owner: '\u200E' } }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { maintenancePlan: { ...planBase, interval: '\u200E' } }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { maintenancePlan: { ...planBase, detection: '\u200E' } }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { maintenancePlan: { ...planBase, spares: [] } }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { maintenancePlan: { ...planBase, spares: ['密封垫', '\u200B 密封垫'] } }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    maintenancePlan: { ...planBase, spares: Array.from({ length: 9 }, (_, index) => `备件 ${index}`) },
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { maintenancePlan: { ...planBase, extra: '未知字段' } }), 'TAIHE_INVALID_INPUT');
  const nestedSecret = m.fail('design', designArgs(caseId, {
    maintenancePlan: { ...planBase, spares: ['api_key=abcdefgh12345678'] },
  }), 'TAIHE_SENSITIVE_INPUT');
  assert.equal(nestedSecret.text.includes('abcdefgh12345678'), false);
  const noPlan = designArgs(caseId);
  delete noPlan.maintenancePlan;
  m.fail('design', noPlan, 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { title: 'Solar Pump', rivals: ['  solar pump  '] }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { title: 'Solar Pump', rivals: ['Solar\u200B Pump'] }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { title: 'Solar Pump', rivals: ['Ｓｏｌａｒ Ｐｕｍｐ'] }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    tests: Array.from({ length: 7 }, (_, index) => ({ test: `试验 ${index}`, result: '结果', evidence: `证据 ${index}` })),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    references: Array.from({ length: 21 }, (_, index) => `来源 ${index}`),
  }), 'TAIHE_INVALID_INPUT');

  const blankEvidence = designArgs(caseId);
  blankEvidence.tests[0].evidence = '\u200E';
  m.fail('design', blankEvidence, 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    tests: [{ test: '空白试次', trial: '\u200E', result: '据称可用' }],
  }), 'TAIHE_INVALID_INPUT');
  const duplicateTest = designArgs(caseId);
  duplicateTest.tests.push({ ...duplicateTest.tests[0], result: '另一个结果', evidence: '另一个记录' });
  m.fail('design', duplicateTest, 'TAIHE_INVALID_INPUT');
  const pipeTrials = m.ok('design', designArgs(caseId, {
    tests: [
      { test: 'A|B', trial: 'C', result: '第一次' },
      { test: 'A', trial: 'B|C', result: '第二次' },
    ],
  }));
  assert.equal(pipeTrials.record.tests.length, 2, 'trial 去重键不得因 | 拼接碰撞');

  m.fail('design', designArgs(caseId, { status: 'prototype', tests: [] }), 'TAIHE_INVALID_INPUT');
  const prototypeNoTests = designArgs(caseId, { status: 'prototype' });
  delete prototypeNoTests.tests;
  m.fail('design', prototypeNoTests, 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    status: 'piloted',
    tests: [{ test: '一次性试点', result: '据称可用' }],
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    status: 'adopted',
    tests: [{ test: '部署观察', result: '据称已安装' }],
  }), 'TAIHE_INVALID_INPUT');

  const stageCase = withCase(m);
  const conceptArgs = designArgs(stageCase.caseId, { status: 'concept' });
  delete conceptArgs.tests;
  const concept = m.ok('design', conceptArgs);
  assert.equal(concept.record.tests.length, 0);
  assert.match(concept.text, /未记录试验/);
  const piloted = m.ok('design', designArgs(stageCase.caseId, { status: 'piloted' }));
  assert.equal(piloted.record.status, 'piloted');
  const adopted = m.ok('design', designArgs(stageCase.caseId, { status: 'adopted' }));
  assert.equal(adopted.record.status, 'adopted');
  const abandonedArgs = designArgs(stageCase.caseId, {
    status: 'abandoned',
    statusReason: '维护成本与备件供应无法持续',
  });
  delete abandonedArgs.tests;
  const abandoned = m.ok('design', abandonedArgs);
  assert.match(abandoned.record.statusReason, /备件/);
  const shelvedArgs = designArgs(stageCase.caseId, {
    status: 'shelved',
    statusReason: '等待更便宜的标准密封件',
  });
  delete shelvedArgs.tests;
  const shelved = m.ok('design', shelvedArgs);
  assert.equal(shelved.record.status, 'shelved');
  m.fail('design', designArgs(stageCase.caseId, { status: 'abandoned' }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(stageCase.caseId, { status: 'shelved', statusReason: '\u200E' }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(stageCase.caseId, { status: 'prototype', statusReason: '不适用' }), 'TAIHE_INVALID_INPUT');
  for (const status of ['concept', 'piloted', 'adopted']) {
    m.fail('design', designArgs(stageCase.caseId, { status, statusReason: '不适用' }), 'TAIHE_INVALID_INPUT');
  }

  m.fail('design', designArgs(caseId, { supersedes: made.designId }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { changeReason: '无来源的理由' }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { changeReason: '   ' }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { supersedes: 'design-missing', changeReason: '续接不存在记录' }), 'TAIHE_TARGET_NOT_FOUND');
  const other = withCase(m);
  m.fail('design', designArgs(other.caseId, { supersedes: made.designId, changeReason: '跨案卷' }), 'TAIHE_INVALID_INPUT');
  const repeatedTests = designArgs(caseId).tests;
  const updated = m.ok('design', designArgs(caseId, {
    supersedes: made.designId,
    changeReason: '获得试点观察后更新维护与证据',
    status: 'piloted',
    tests: [...repeatedTests, { ...repeatedTests[0], trial: 'run-2', result: '再次运行输出下降约 8%', evidence: '合成记录 A-3' }],
  }));
  assert.equal(m.state.designs[made.designId].supersededBy, updated.designId);
  const branch = m.fail('design', designArgs(caseId, { supersedes: made.designId, changeReason: '再次分叉' }), 'TAIHE_GATE_BLOCKED');
  assert.match(branch.text, /不能再次分叉/);
  const third = m.ok('design', designArgs(caseId, {
    supersedes: updated.designId,
    changeReason: '第二次更新以检验三层链',
    status: 'adopted',
  }));
  assert.equal(m.state.designs[updated.designId].supersededBy, third.designId);
  const branchUpdated = m.fail('design', designArgs(caseId, { supersedes: updated.designId, changeReason: '对已被接续记录再分叉' }), 'TAIHE_GATE_BLOCKED');
  assert.match(branchUpdated.text, /不能再次分叉/);

  const objection = m.ok('test', {
    caseId,
    kind: 'objection',
    claim: '维护者离开后的接手安排仍未解释',
    speaker: 'maintainer',
    targetId: third.designId,
  });
  assert.equal(objection.record.distinctParticipant, false);
  const replyToDesign = m.fail('test', {
    caseId,
    kind: 'reply',
    claim: '不能直接回复非 objection 的设计记录',
    speaker: 'reviewer',
    targetId: third.designId,
  }, 'TAIHE_INVALID_INPUT');
  assert.match(replyToDesign.text, /objection/);
  const repaired = m.ok('reflect', repairArgs(caseId, { earlierRecordId: third.designId }));
  assert.equal(repaired.record.earlierRecordId, third.designId);

  const view = buildStatusView(m.state, { caseId });
  assert.equal(view.selectedCase.counts.designs, 4);
  assert.equal(view.totals.designs, 9);
  const rendered = renderStatus(view);
  assert.match(rendered, /designs 4/);
  assert.match(rendered, /design .*status=adopted/);
  assert.match(rendered, /supersededBy=/);
});

test('design.bio: biological source, mapping, mismatch, attribution and gates', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const made = m.ok('design', designArgs(caseId, { bio: bioArgs() }));
  assert.equal(made.record.bio.source.level, 'organism');
  assert.equal(made.record.bio.source.evidenceStatus, 'literature');
  assert.equal(made.record.bio.mapping.length, 2);
  assert.equal(made.record.bio.mapping[0].relation, 'form');
  assert.equal(made.record.bio.mismatch.length, 2);
  assert.equal(made.record.bio.attribution.status, 'cannot-distinguish');
  assert.equal(made.record.bio.source.references[0], '合成生物来源说明 B-1');
  assert.match(made.record.bio.claim, /合成声称/);
  assert.match(made.text, /bio 仿生映射/);

  const noRefsBio = bioArgs();
  delete noRefsBio.source.references;
  const noRefs = m.ok('design', designArgs(caseId, { status: 'concept', tests: [], bio: noRefsBio }));
  assert.equal(noRefs.record.bio.source.references, undefined);

  const emptyRefsBio = bioArgs({ source: { ...bioArgs().source, references: [] } });
  const emptyRefs = m.ok('design', designArgs(caseId, { status: 'concept', tests: [], bio: emptyRefsBio }));
  assert.equal(emptyRefs.record.bio.source.references, undefined);

  const noBio = m.ok('design', designArgs(caseId, { status: 'concept', tests: [] }));
  assert.equal('bio' in noBio.record, false);

  const conceptArgs = designArgs(caseId, {
    status: 'concept',
    bio: bioArgs({ attribution: { status: 'untested', note: '概念阶段尚未做试验' } }),
  });
  delete conceptArgs.tests;
  const concept = m.ok('design', conceptArgs);
  assert.equal(concept.record.bio.attribution.status, 'untested');

  m.fail('design', designArgs(caseId, { bio: bioArgs({ function: '\u200E' }) }), 'TAIHE_INVALID_INPUT');
  const noSource = designArgs(caseId, { bio: bioArgs() });
  delete noSource.bio.source;
  m.fail('design', noSource, 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ source: { ...bioArgs().source, organism: '\u200E' } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ source: { ...bioArgs().source, level: 'cellular' } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ source: { ...bioArgs().source, evidenceStatus: 'anecdote' } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ source: { ...bioArgs().source, references: ['A', '\u200B A'] } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ source: { ...bioArgs().source, references: Array.from({ length: 9 }, (_, index) => `来源 ${index}`) } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { bio: bioArgs({ mapping: [] }) }), 'TAIHE_INVALID_INPUT');
  const blankMapping = bioArgs();
  blankMapping.mapping[0].from = '\u200E';
  m.fail('design', designArgs(caseId, { bio: blankMapping }), 'TAIHE_INVALID_INPUT');
  const duplicateMapping = bioArgs();
  duplicateMapping.mapping.push({ ...duplicateMapping.mapping[0] });
  m.fail('design', designArgs(caseId, { bio: duplicateMapping }), 'TAIHE_INVALID_INPUT');
  const extraBio = bioArgs();
  extraBio.extra = 'x';
  m.fail('design', designArgs(caseId, { bio: extraBio }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ mapping: [{ from: '形态', to: '部件', relation: 'magic' }] }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { bio: bioArgs({ mismatch: [] }) }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { bio: bioArgs({ mismatch: ['尺度差异', '\u200B 尺度差异'] }) }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, { bio: bioArgs({ claim: '\u200E' }) }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ claim: 'ａｐｉ＿ｋｅｙ＝abcdefgh12345678' }),
  }), 'TAIHE_SENSITIVE_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ claim: 'api\u200b_key=abcdefgh12345678' }),
  }), 'TAIHE_SENSITIVE_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ mapping: [{ from: 'ａｐｉ＿ｋｅｙ＝abcdefgh12345678', to: '部件', relation: 'form' }] }),
  }), 'TAIHE_SENSITIVE_INPUT');
  const secretOldField = designArgs(caseId, { bio: bioArgs() });
  secretOldField.maintenancePlan.owner = 'ａｐｉ＿ｋｅｙ＝abcdefgh12345678';
  m.fail('design', secretOldField, 'TAIHE_SENSITIVE_INPUT');
  assert.equal(findSecretLike({ meta: { token: ['abcdef'] } }).kind, 'secret-named-field');
  assert.equal(findSecretLike({ meta: { token: { value: 'abcdef' } } }).kind, 'secret-named-field');
  assert.equal(findSecretLike({ meta: { token: 123456 } }).kind, 'secret-named-field');
  const noAttribution = bioArgs();
  delete noAttribution.attribution;
  m.fail('design', designArgs(caseId, { bio: noAttribution }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ attribution: { status: 'untested', note: '\u200E' } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ attribution: { status: 'unsupported', note: '未知状态' } }),
  }), 'TAIHE_INVALID_INPUT');

  m.fail('design', designArgs(caseId, {
    bio: bioArgs({ attribution: { status: 'controlled', note: '声称有对照' } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    status: 'piloted',
    bio: bioArgs({ attribution: { status: 'controlled', note: '声称有对照' } }),
    tests: [
      { test: '对照试验', result: 'x', comparison: '普通基线' },
      { test: '另一试验', result: 'x', evidence: 'E' },
    ],
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    status: 'piloted',
    bio: bioArgs({ attribution: { status: 'untested', note: '试点期仍未测归因' } }),
  }), 'TAIHE_INVALID_INPUT');
  m.fail('design', designArgs(caseId, {
    status: 'adopted',
    bio: bioArgs({ attribution: { status: 'untested', note: '采用期仍未测归因' } }),
  }), 'TAIHE_INVALID_INPUT');
  const controlled = m.ok('design', designArgs(caseId, {
    status: 'piloted',
    bio: bioArgs({ attribution: { status: 'controlled', note: '有普通导流罩对照' } }),
    tests: [{
      test: '对照试验',
      trial: 'run-1',
      result: '合成结果：与非仿生导流罩比较',
      evidence: '合成记录 C-1',
      comparison: '普通导流罩（非仿生基线）',
    }],
  }));
  assert.match(controlled.record.tests[0].comparison, /普通导流罩.*非仿生基线/);
  assert.equal(controlled.record.bio.attribution.status, 'controlled');
  const piloted = m.ok('design', designArgs(caseId, { status: 'piloted', bio: bioArgs() }));
  assert.equal(piloted.record.bio.attribution.status, 'cannot-distinguish');
  const adopted = m.ok('design', designArgs(caseId, { status: 'adopted', bio: bioArgs() }));
  assert.equal(adopted.record.bio.attribution.status, 'cannot-distinguish');
  const samePair = m.ok('design', designArgs(caseId, {
    status: 'piloted',
    bio: bioArgs({
      mapping: [
        { from: '形态', to: '部件', relation: 'form' },
        { from: '形态', to: '部件', relation: 'mechanism' },
      ],
      attribution: { status: 'disputed', note: '不同映射层次且归因有争议' },
    }),
  }));
  assert.equal(samePair.record.bio.mapping.length, 2);
  assert.equal(samePair.record.bio.attribution.status, 'disputed');

  const objection = m.ok('test', {
    caseId,
    kind: 'objection',
    claim: '生物来源是否足以解释降噪收益仍需对照',
    speaker: 'reviewer',
    targetId: made.designId,
  });
  assert.equal(objection.record.targetId, made.designId);
  const repaired = m.ok('reflect', repairArgs(caseId, { earlierRecordId: made.designId }));
  assert.equal(repaired.record.earlierRecordId, made.designId);

  const legacyState = structuredClone(m.state);
  delete legacyState.designs[made.designId].bio;
  const legacyView = buildStatusView(normalizeState(legacyState, 'session-engine'), { caseId });
  assert.equal(legacyView.selectedCase.counts.designs, 9);
  const legacyLine = renderStatus(legacyView).split('\n').find((line) => line.includes(made.designId));
  assert.ok(legacyLine);
  assert.equal(legacyLine.includes('bio='), false);

  const view = buildStatusView(m.state, { caseId });
  assert.equal(view.selectedCase.counts.designs, 9);
  assert.equal(view.totals.designs, 9);
  const rendered = renderStatus(view);
  assert.match(rendered, /bio=controlled/);
  assert.match(rendered, /bio=cannot-distinguish/);
  assert.match(rendered, /bio=disputed/);
});

test('reflect: self, exception and repair modes with strict field separation', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const selfBase = selfReflectArgs(caseId);
  const selfOk = m.ok('reflect', selfBase);
  assert.equal(selfOk.record.reflectKind, 'self');
  m.fail('reflect', { ...selfReflectArgs(caseId), safeguards: [] }, 'TAIHE_INVALID_INPUT');
  m.fail('reflect', { ...selfReflectArgs(caseId), assessment: 'unclear', correction: '' }, 'TAIHE_INVALID_INPUT');
  m.fail('reflect', { ...selfReflectArgs(caseId), norm: '不属于 self 的字段' }, 'TAIHE_INVALID_INPUT');

  const exc = m.ok('reflect', exceptionArgs(caseId));
  assert.equal(exc.record.chosenFollows, 'exception');
  m.fail('reflect', exceptionArgs(caseId, { chosen: '不存在的选项' }), 'TAIHE_INVALID_INPUT');
  m.fail('reflect', exceptionArgs(caseId, { returnToNorm: '' }), 'TAIHE_INVALID_INPUT');
  const normChosen = exceptionArgs(caseId, { chosen: '先完成测试再安装' });
  delete normChosen.returnToNorm;
  m.ok('reflect', normChosen);

  const repair = repairArgs(caseId);
  m.fail('reflect', { ...repair, earlierRecordId: 'missing-id' }, 'TAIHE_TARGET_NOT_FOUND');
  const repairOk = m.ok('reflect', { ...repair, earlierRecordId: selfOk.reflectionId });
  assert.equal(repairOk.record.earlierRecordId, selfOk.reflectionId);
});

test('act.plan and act.review: fixed criteria, complete coverage, outcome consistency', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const plan = m.ok('act.plan', planArgs(caseId));
  const planBefore = structuredClone(m.state.acts[plan.planId]);

  const missing = reviewArgs(caseId, plan.planId);
  missing.criterionResults.pop();
  const missingResult = m.fail('act.review', missing, 'TAIHE_INVALID_INPUT');
  assert.match(missingResult.text, /未覆盖全部原判据/);
  const extra = reviewArgs(caseId, plan.planId);
  extra.criterionResults[1].criterion = '新增的判据';
  m.fail('act.review', extra, 'TAIHE_INVALID_INPUT');
  const duplicate = reviewArgs(caseId, plan.planId);
  duplicate.criterionResults[1].criterion = duplicate.criterionResults[0].criterion;
  m.fail('act.review', duplicate, 'TAIHE_INVALID_INPUT');
  m.fail('act.review', { ...reviewArgs(caseId, plan.planId), outcome: 'partial' }, 'TAIHE_GATE_BLOCKED');
  const observedBad = reviewArgs(caseId, plan.planId);
  observedBad.criterionResults[1].met = false;
  m.fail('act.review', observedBad, 'TAIHE_GATE_BLOCKED');
  const partialOk = m.ok('act.review', { ...observedBad, outcome: 'partial' });
  assert.equal(partialOk.record.outcome, 'partial');
  m.fail('act.review', { ...reviewArgs(caseId, 'review-does-not-exist') }, 'TAIHE_TARGET_NOT_FOUND');
  m.fail('act.review', { ...reviewArgs(caseId, partialOk.reviewId) }, 'TAIHE_INVALID_INPUT');
  assert.deepEqual(m.state.acts[plan.planId], planBefore, 'reviews must never mutate the original plan');
});

test('path: one open field, observations, proposals and conservative approval', () => {
  const m = machine();
  m.fail('path.observe', { observation: '无场域', basis: '无' }, 'TAIHE_GATE_BLOCKED');
  const open = m.ok('path.open', pathOpenArgs());
  assert.equal(open.subject, 'delivery');
  m.fail('path.open', pathOpenArgs({ title: '第二个' }), 'TAIHE_GATE_BLOCKED');
  m.ok('path.observe', { subject: 'delivery', observation: '工具列表已变化', basis: 'Tool.listTools' });
  m.fail('path.observe', { subject: 'delivery', observation: '过大', basis: 'x', meta: { big: 'x'.repeat(9000) } }, 'TAIHE_INVALID_INPUT');

  const pending = m.ok('path.propose', pathProposeArgs({ approval: 'pending' }));
  assert.equal(computeProposalStatus(m.state.paths.delivery).state, 'pending-approval');
  for (const approval of ['rejected', 'LGTM', 'maybe', '未批准?', '待批']) {
    m.ok('path.propose', pathProposeArgs({ approval }));
    assert.equal(computeProposalStatus(m.state.paths.delivery).state, 'pending-approval', approval);
  }
  m.ok('path.propose', pathProposeArgs({ approval: '已批准：owner' }));
  assert.equal(computeProposalStatus(m.state.paths.delivery).state, 'pending-verification');
  assert.equal(pending.record.approvalState, 'not-approved');
});

test('path.audit: truth table, reviewer downgrade, boundary cap and custom scope', () => {
  const m = machine();
  m.ok('path.open', pathOpenArgs());
  const ids = ['evidence', 'counterexample', 'cost', 'safety', 'handoff'];

  const self = m.ok('path.audit', auditArgs({ auditor: 'self', reviewer: 'someone' }));
  assert.equal(self.verdict, 'INCONCLUSIVE');
  assert.equal(self.record.selfAuditOnly, true);
  assert.equal(self.record.complete, true);

  const sameAuthor = m.ok('path.audit', auditArgs({ auditor: 'fresh', reviewer: 'lead', author: 'lead' }));
  assert.equal(sameAuthor.verdict, 'INCONCLUSIVE');
  assert.equal(sameAuthor.record.selfAuditOnly, true);
  const selfReviewer = m.ok('path.audit', auditArgs({ auditor: 'fresh', reviewer: 'self', author: 'lead' }));
  assert.equal(selfReviewer.record.selfAuditOnly, true);
  const missingReviewer = m.ok('path.audit', auditArgs({ auditor: 'fresh', reviewer: undefined, author: 'lead' }));
  assert.equal(missingReviewer.record.selfAuditOnly, true);

  const pass = m.ok('path.audit', auditArgs());
  assert.equal(pass.verdict, 'PASS');
  assert.equal(pass.record.complete, true);
  assert.equal(pass.record.independenceDeclared, true);

  const found = m.ok('path.audit', auditArgs({ checks: deliveryAuditChecks(ids, { cost: 'found' }) }));
  assert.equal(found.verdict, 'FAIL');
  assert.equal(found.record.complete, true);

  const incomplete = m.ok('path.audit', auditArgs({ checks: deliveryAuditChecks(ids.slice(0, 4)) }));
  assert.equal(incomplete.verdict, 'INCONCLUSIVE');
  assert.equal(incomplete.record.complete, false);
  assert.deepEqual(incomplete.record.missing, ['handoff']);
  const unchecked = m.ok('path.audit', auditArgs({ checks: deliveryAuditChecks(ids, { safety: 'unchecked' }) }));
  assert.equal(unchecked.verdict, 'INCONCLUSIVE');
  assert.equal(unchecked.record.complete, false);
  assert.deepEqual(unchecked.record.unchecked, ['safety']);

  const basisMissing = auditArgs({ checks: deliveryAuditChecks(ids, { safety: 'unchecked' }) });
  basisMissing.checks[0].basis = '';
  m.fail('path.audit', basisMissing, 'TAIHE_INVALID_INPUT');
  const basisClearMissing = auditArgs();
  delete basisClearMissing.checks[0].basis;
  m.fail('path.audit', basisClearMissing, 'TAIHE_INVALID_INPUT');
  const foundNoFix = auditArgs({ checks: deliveryAuditChecks(ids, { cost: 'found' }) });
  delete foundNoFix.checks[2].fix;
  m.fail('path.audit', foundNoFix, 'TAIHE_INVALID_INPUT');
  m.fail('path.audit', auditArgs({ checks: [...deliveryAuditChecks(ids), { id: 'coverage', status: 'clear', basis: 'out of scope' }] }), 'TAIHE_INVALID_INPUT');
  m.fail('path.audit', auditArgs({ protocol: 'custom', scope: ['evidence', 'cost'] }), 'TAIHE_INVALID_INPUT');
  const custom = m.ok('path.audit', auditArgs({ protocol: 'custom', scope: ['evidence', 'coverage', 'artifact'], checks: deliveryAuditChecks(['evidence', 'coverage', 'artifact']) }));
  assert.equal(custom.verdict, 'PASS');

  m.ok('path.open', pathOpenArgs({ subject: 'personal', requestKind: 'personal_religious', referralTo: '当地牧者', referralNextStep: '先咨询合格牧者' }));
  const personalAudit = m.ok('path.audit', auditArgs({ subject: 'personal' }));
  assert.equal(personalAudit.verdict, 'INCONCLUSIVE');
  assert.equal(personalAudit.record.boundaryCapped, true);
  m.fail('path.close', { subject: 'personal', outcome: 'delivered', summary: '完成', successResults: [{ criterion: '工具全部注册', met: true, basis: 'x' }, { criterion: '旧插件停用后调用成功', met: true, basis: 'y' }] }, 'TAIHE_GATE_BLOCKED');
});

test('path: latest audit (any auditor) binds proposals and can withdraw establishment', () => {
  const m = machine();
  m.ok('path.open', pathOpenArgs());
  const prop = m.ok('path.propose', pathProposeArgs());
  assert.equal(prop.record.proposalId, undefined);
  let status = computeProposalStatus(m.state.paths.delivery);
  assert.equal(status.state, 'pending-verification');
  const pass = m.ok('path.audit', auditArgs());
  assert.equal(pass.verdict, 'PASS');
  status = computeProposalStatus(m.state.paths.delivery);
  assert.equal(status.state, 'established-reported');
  assert.equal(status.established, true);

  const selfAfter = m.ok('path.audit', auditArgs({ auditor: 'self' }));
  assert.equal(selfAfter.verdict, 'INCONCLUSIVE');
  status = computeProposalStatus(m.state.paths.delivery);
  assert.equal(status.state, 'not-established');
  assert.match(status.reason, /latest-not-pass/);

  const wrongArtifact = m.ok('path.audit', auditArgs({ artifact: 'other-artifact' }));
  assert.equal(wrongArtifact.verdict, 'PASS');
  status = computeProposalStatus(m.state.paths.delivery);
  assert.equal(status.state, 'not-established');
  assert.match(status.reason, /artifact-mismatch/);

  const passAgain = m.ok('path.audit', auditArgs());
  assert.equal(passAgain.verdict, 'PASS');
  assert.equal(computeProposalStatus(m.state.paths.delivery).state, 'established-reported');

  const newProposal = m.ok('path.propose', pathProposeArgs({ proposal: '第二版提案', artifact: 'dsh-taihe/preset-v2' }));
  status = computeProposalStatus(m.state.paths.delivery);
  assert.equal(status.proposalId, newProposal.proposalId);
  assert.equal(status.state, 'pending-verification', 'old PASS must not certify a newer proposal');
  m.ok('path.audit', auditArgs({ artifact: 'dsh-taihe/preset-v2' }));
  assert.equal(computeProposalStatus(m.state.paths.delivery).state, 'established-reported');
});

test('path: proposal without appliedEvidence stays pending change evidence', () => {
  const m = machine();
  m.ok('path.open', pathOpenArgs());
  m.ok('path.propose', pathProposeArgs({ appliedEvidence: [] }));
  m.ok('path.audit', auditArgs());
  const status = computeProposalStatus(m.state.paths.delivery);
  assert.equal(status.state, 'pending-change-evidence');
  assert.equal(status.established, false);
});

test('path.handoff: ack, restatement, decline, needs-more, audit order and artifact matching', () => {
  const m = machine();
  m.ok('path.open', pathOpenArgs());
  const beforeAuditHandoff = m.ok('path.handoff', {
    subject: 'delivery',
    from: 'lead',
    to: 'reviewer',
    artifact: 'dsh-taihe/preset',
    next: '复核',
    receiverAck: true,
    receiverResponse: 'accepted',
    receiverRestatement: '已复述目标、证据、未竟项与停止线',
  });
  assert.equal(computeHandoffStatus(m.state.paths.delivery, beforeAuditHandoff.record).state, 'awaiting-audit');
  m.ok('path.audit', auditArgs());
  assert.equal(computeHandoffStatus(m.state.paths.delivery, beforeAuditHandoff.record).state, 'completed-reported');

  const cases = [
    [{ receiverAck: false, receiverResponse: 'accepted', receiverRestatement: '复述' }, 'awaiting-ack'],
    [{ receiverAck: true, receiverResponse: 'pending', receiverRestatement: '复述' }, 'awaiting-ack'],
    [{ receiverAck: true, receiverResponse: 'declined', receiverRestatement: '复述' }, 'declined'],
    [{ receiverAck: false, receiverResponse: 'needs_more', receiverRestatement: '复述' }, 'needs-more'],
    [{ receiverAck: true, receiverResponse: 'accepted', receiverRestatement: '' }, 'incomplete-restatement'],
  ];
  for (const [extra, expected] of cases) {
    const handoff = m.ok('path.handoff', {
      subject: 'delivery', from: 'lead', to: 'reviewer', artifact: 'dsh-taihe/preset', next: '复核', ...extra,
    });
    assert.equal(computeHandoffStatus(m.state.paths.delivery, handoff.record).state, expected, JSON.stringify(extra));
  }
  const accepted = m.ok('path.handoff', {
    subject: 'delivery', from: 'lead', to: 'reviewer', artifact: 'dsh-taihe/preset', next: '复核',
    receiverAck: true, receiverResponse: 'accepted', receiverRestatement: ['目标', '证据', '停止线'],
  });
  // Earlier audit is not after this handoff.
  assert.equal(computeHandoffStatus(m.state.paths.delivery, accepted.record).state, 'awaiting-audit');
  m.ok('path.audit', auditArgs({ artifact: 'different-artifact' }));
  assert.equal(computeHandoffStatus(m.state.paths.delivery, accepted.record).state, 'awaiting-review');
  m.ok('path.audit', auditArgs());
  assert.equal(computeHandoffStatus(m.state.paths.delivery, accepted.record).state, 'completed-reported');
  // A newer self audit withdraws completion even if an earlier independent PASS exists.
  m.ok('path.audit', auditArgs({ auditor: 'self' }));
  const withdrawn = computeHandoffStatus(m.state.paths.delivery, accepted.record);
  assert.equal(withdrawn.completed, false);
  assert.match(withdrawn.reason, /latest-not-pass/);
});

test('path.close: delivered requires all criteria, bases, no debts, latest audit not blocking', () => {
  const m = machine();
  const open = m.ok('path.open', pathOpenArgs());
  const full = [
    { criterion: '工具全部注册', met: true, basis: 'Tool.listTools' },
    { criterion: '旧插件停用后调用成功', met: true, basis: '隔离测试' },
  ];
  m.fail('path.close', { subject: 'delivery', outcome: 'delivered', summary: '完成' }, 'TAIHE_GATE_BLOCKED');
  m.fail('path.close', { subject: 'delivery', outcome: 'delivered', summary: '完成', successResults: full.slice(0, 1) }, 'TAIHE_GATE_BLOCKED');
  m.fail('path.close', { subject: 'delivery', outcome: 'delivered', summary: '完成', successResults: [{ ...full[0] }, { ...full[1], criterion: '移动后的判据' }] }, 'TAIHE_INVALID_INPUT');
  m.fail('path.close', { subject: 'delivery', outcome: 'delivered', summary: '完成', successResults: [full[0], { ...full[1], met: false }] }, 'TAIHE_GATE_BLOCKED');
  m.fail('path.close', { subject: 'delivery', outcome: 'handed_off', summary: '交接' }, 'TAIHE_INVALID_INPUT');
  const delivered = m.ok('path.close', { subject: 'delivery', outcome: 'delivered', summary: '完成并验证', successResults: full });
  assert.equal(delivered.record.closeOutcome, 'delivered');
  assert.equal(m.state.paths.delivery.open, null);
  assert.equal(m.state.paths.delivery.closedFields.length, 1);

  m.ok('path.open', pathOpenArgs({ title: '第二轮' }));
  m.ok('path.propose', pathProposeArgs());
  const failedAudit = m.ok('path.audit', auditArgs({ checks: deliveryAuditChecks(['evidence', 'counterexample', 'cost', 'safety', 'handoff'], { safety: 'found' }) }));
  assert.equal(failedAudit.verdict, 'FAIL');
  const blocked = m.fail('path.close', { subject: 'delivery', outcome: 'delivered', summary: '未修就交付', successResults: full }, 'TAIHE_GATE_BLOCKED');
  assert.match(blocked.text, /最新审计/);
  const stopped = m.ok('path.close', { subject: 'delivery', outcome: 'stopped', summary: '带着未解问题停止', debts: ['继续修复 safety'] });
  assert.equal(stopped.record.closeOutcome, 'stopped');
  assert.equal(m.state.paths.delivery.debts.length, 1);
  m.ok('path.open', pathOpenArgs({ title: '第三轮' }));
  const debtBlocked = m.fail('path.close', { subject: 'delivery', outcome: 'delivered', summary: '想忽略旧欠项', successResults: full }, 'TAIHE_GATE_BLOCKED');
  assert.match(debtBlocked.text, /未清欠项/);
  m.fail('path.open', pathOpenArgs({ requestKind: 'crisis' }), 'TAIHE_INVALID_INPUT');
});

test('idempotency: same op+key replays once, different payload conflicts, other op independent', () => {
  const m = machine();
  const args = { ...frameArgs(), requestId: 'idem-1' };
  const first = applyOp(m.state, 'frame', args, { at: AT, id: 'case-idem' });
  assert.equal(first.ok, true);
  const before = JSON.stringify(first.state);
  const replay = applyOp(first.state, 'frame', args, { at: AT, id: 'case-other' });
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);
  assert.equal(JSON.stringify(first.state), before);
  assert.equal(replay.state, undefined);
  const conflict = applyOp(first.state, 'frame', { ...args, title: '不同载荷' }, { at: AT, id: 'case-other' });
  assert.equal(conflict.error, 'TAIHE_IDEMPOTENCY_CONFLICT');
  const otherOp = applyOp(first.state, 'status', args, { at: AT });
  assert.equal(otherOp.ok, false, 'status is not a write op');

  // A failed call does not consume the key; a different op may reuse the id.
  const m2 = machine();
  const fail = applyOp(m2.state, 'frame', { ...args, title: '' }, { at: AT, id: 'case-bad' });
  assert.equal(fail.ok, false);
  const retry = applyOp(m2.state, 'frame', args, { at: AT, id: 'case-retry' });
  assert.equal(retry.ok, true);
  const cid = retry.caseId;
  const otherTool = applyOp(retry.state, 'evidence', { ...evidenceArgs(cid), requestId: 'idem-1' }, { at: AT, id: 'ev-idem' });
  assert.equal(otherTool.ok, true);
  assert.equal(otherTool.replayed, undefined);
});

test('request limits: arrays above maxItems are rejected with field-level feedback', () => {
  const m = machine();
  const { caseId } = withCase(m);
  const result = m.fail('evidence', evidenceArgs(caseId, { unknowns: Array.from({ length: 31 }, (_, i) => `u${i}`) }), 'TAIHE_INVALID_INPUT');
  assert.match(result.text, /unknowns/);
});

test('state normalization and views: strict session/version, selected case/path, map content', () => {
  const m = machine();
  const { caseId } = withCase(m);
  m.ok('evidence', evidenceArgs(caseId));
  m.ok('clarify', clarifyArgs(caseId));
  m.ok('incident', incidentArgs(caseId));
  m.ok('archive', archiveArgs(caseId));
  m.ok('design', designArgs(caseId));
  m.ok('path.open', pathOpenArgs());
  const view = buildStatusView(m.state, { caseId, subject: 'delivery' });
  assert.equal(view.selectedCase.case.id, caseId);
  assert.equal(view.selectedCase.counts.evidence, 1);
  assert.equal(view.selectedCase.counts.clarifications, 1);
  assert.equal(view.selectedCase.counts.incidents, 1);
  assert.equal(view.selectedCase.counts.archives, 1);
  assert.equal(view.selectedCase.counts.designs, 1);
  assert.equal(view.totals.incidents, 1);
  assert.equal(view.totals.archives, 1);
  assert.equal(view.totals.designs, 1);
  assert.equal(view.selectedPath.subject, 'delivery');
  assert.match(renderStatus(view), /太和台账总览/);
  assert.match(renderStatus(view, 'json'), /"selectedCase"/);
  assert.equal(buildStatusView(m.state, { caseId: 'missing' }).selectedCase, null);
  assert.equal(buildStatusView(m.state).totals.cases, 1);

  assert.throws(() => normalizeState({ ...m.state, version: 2 }, 'session-engine'), /version/);
  assert.throws(() => normalizeState({ ...m.state, sessionId: 'other' }, 'session-engine'), /sessionId/);
  assert.throws(() => normalizeState({ ...m.state, requests: JSON.parse('{"evil":{"__proto__":{"x":1}}}') }, 'session-engine'), /reserved/);
  assert.throws(() => normalizeState({ ...m.state, cases: [] }, 'session-engine'), /map/);
  assert.throws(() => normalizeState({ ...m.state, clarifications: [] }, 'session-engine'), /map/);
  assert.throws(() => normalizeState({ ...m.state, incidents: [] }, 'session-engine'), /map/);
  assert.throws(() => normalizeState({ ...m.state, designs: [] }, 'session-engine'), /map/);
  const legacy = { ...m.state };
  delete legacy.clarifications;
  assert.deepEqual(normalizeState(legacy, 'session-engine').clarifications, {});
  delete legacy.incidents;
  delete legacy.archives;
  delete legacy.designs;
  const legacyBoth = normalizeState(legacy, 'session-engine');
  assert.deepEqual(legacyBoth.clarifications, {});
  assert.deepEqual(legacyBoth.incidents, {});
  assert.deepEqual(legacyBoth.archives, {});
  assert.deepEqual(legacyBoth.designs, {});
  const explicitUndefined = normalizeState({ ...m.state, incidents: undefined, clarifications: undefined, archives: undefined, designs: undefined }, 'session-engine');
  assert.deepEqual(explicitUndefined.incidents, {});
  assert.deepEqual(explicitUndefined.clarifications, {});
  assert.deepEqual(explicitUndefined.archives, {});
  assert.deepEqual(explicitUndefined.designs, {});
  assert.equal(buildStatusView(explicitUndefined).totals.incidents, 0);
  assert.equal(buildStatusView(explicitUndefined).totals.archives, 0);
  assert.equal(buildStatusView(explicitUndefined).totals.designs, 0);

  const map = mapView();
  assert.equal(map.ops.length, 20);
  assert.ok(map.ops.some((entry) => entry.op === 'clarify'));
  assert.ok(map.ops.some((entry) => entry.op === 'incident'));
  assert.ok(map.ops.some((entry) => entry.op === 'archive'));
  assert.ok(map.ops.some((entry) => entry.op === 'design'));
  assert.ok(map.stateModel.caseMaps.includes('archives'));
  assert.ok(map.stateModel.caseMaps.includes('designs'));
  assert.equal(map.tools.length, 3);
  assert.ok(map.legacyMapping.some((entry) => entry.bundle === 'dsh-bahai'));
  assert.match(renderMap(map), /审计真值表/);
  assert.match(renderMap(map), /不移植/);
});

test('map and status schema validation does not touch disk-backed operations', () => {
  const state = initialState('s');
  assert.equal(applyOp(state, 'map', {}, { at: AT }).ok, false);
  const r = applyOp(state, 'status', { format: 'yaml' }, { at: AT });
  assert.equal(r.error, 'TAIHE_INVALID_INPUT');
  assert.equal(r.op, 'status');
});
