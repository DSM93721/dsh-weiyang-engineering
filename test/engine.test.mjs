import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyOp, bayesRange, buildBriefView, buildNextView, calibrationSummary, initialState,
  normalizeState, renderBrief, renderMap, buildMapView,
} from '../lib/engine.js';
import { OP_SCHEMAS } from '../lib/schema.js';
import { validateSchema } from '../lib/validate.js';
import { campaignArgs } from './fixtures.mjs';

function run(state, op, args, meta = { sessionId: 'session-a', now: 1700000000000 }) {
  const errors = validateSchema(OP_SCHEMAS[op], args, 'args');
  assert.deepEqual(errors, [], `${op} schema: ${errors.join('; ')}`);
  return applyOp(state, op, args, meta);
}

function opened(overrides = {}) {
  const result = run(initialState(), 'campaign.open', campaignArgs(overrides));
  assert.equal(result.ok, true, result.message);
  const state = result.state;
  const campaign = state.campaigns[result.id];
  const hyps = result.hypotheses;
  return { state, campaign, hyps };
}

function planArgs(campaignId, hypothesisId, overrides = {}) {
  return {
    campaignId,
    hypothesisId,
    question: '小样本探针是否显示 A 的增益？',
    predictions: { ifTrue: 'A 的增益超过 10%', ifFalse: 'A 与 B 无差异' },
    costUnits: 5,
    stopIf: '样本量不足或出现反例',
    ...overrides,
  };
}

function decisionArgs(campaignId, overrides = {}) {
  return {
    campaignId,
    question: '下一步做哪个探针？',
    options: [
      { label: '现状基线', action: '继续用 B', costUnits: 0, risk: 'low', reversible: true, statusQuo: true },
      { label: '探针 A', action: '跑 A 的小样本探针', costUnits: 5, risk: 'medium', reversible: true, statusQuo: false },
    ],
    chosen: '探针 A',
    rationale: '便宜且能区分 A 与 B',
    assumptions: ['样本充足'],
    tripwires: [{ signal: '两次结果都落在预测之外', response: '停止并复核探针', owner: 'lead' }],
    stopLine: '两次无差异即停止',
    reviewTrigger: '探针完成后',
    owner: 'lead',
    ...overrides,
  };
}

test('campaign.open requires a real portfolio and clean list semantics', () => {
  const args = campaignArgs();
  const good = run(initialState(), 'campaign.open', args);
  assert.equal(good.ok, true);
  assert.equal(good.hypotheses.length, 2);
  assert.equal(good.next.mode, 'plan-probe');
  const noBaseline = campaignArgs({ hypotheses: [args.hypotheses[0], { ...args.hypotheses[0], role: 'subsidiary', claim: '一个没有现状对照的附随假设' }] });
  assert.equal(run(initialState(), 'campaign.open', noBaseline).ok, false);
  const noPrimary = campaignArgs({ hypotheses: [
    { ...args.hypotheses[0], role: 'rival', claim: '竞争解释一' },
    { ...args.hypotheses[1], role: 'null' },
  ] });
  assert.equal(run(initialState(), 'campaign.open', noPrimary).ok, false);
  const duplicateClaims = campaignArgs({ hypotheses: [args.hypotheses[0], { ...args.hypotheses[1], claim: '  方法 A  有额外增益 ' }] });
  assert.equal(run(initialState(), 'campaign.open', duplicateClaims).ok, false);
  const badRange = campaignArgs({ hypotheses: [args.hypotheses[0], { ...args.hypotheses[1], prior: { lo: 0.8, hi: 0.2 } }] });
  assert.equal(run(initialState(), 'campaign.open', badRange).ok, false);
  const badBudget = campaignArgs({ budget: { rounds: 3, costUnits: 20, staleRounds: 4 } });
  assert.equal(run(initialState(), 'campaign.open', badBudget).ok, false);
  const invisible = campaignArgs({ title: '\u200b\u0301' });
  assert.equal(run(initialState(), 'campaign.open', invisible).ok, false);
});

test('Bayesian update keeps interval uncertainty and direction is evidence-relative', () => {
  const point = bayesRange({ lo: 0.4, hi: 0.4 }, { ifTrue: { lo: 0.8, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.2 } });
  assert.ok(Math.abs(point.hi - 0.727273) < 1e-5);
  assert.equal(point.direction, 'supports');
  const wide = bayesRange({ lo: 0.4, hi: 0.6 }, { ifTrue: { lo: 0.6, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.4 } });
  assert.equal(wide.direction, 'inconclusive');
  assert.ok(wide.lo <= 0.5 && wide.hi >= 0.857);
  const weakening = bayesRange({ lo: 0.4, hi: 0.6 }, { ifTrue: { lo: 0.2, hi: 0.2 }, ifFalse: { lo: 0.8, hi: 0.8 } });
  assert.equal(weakening.direction, 'weakens');
  const zero = bayesRange({ lo: 0.5, hi: 0.5 }, { ifTrue: { lo: 0, hi: 0 }, ifFalse: { lo: 0.5, hi: 0.5 } });
  assert.equal(zero.lo, 0);
  assert.equal(zero.hi, 0);
  const degenerate = bayesRange({ lo: 1, hi: 1 }, { ifTrue: { lo: 0, hi: 0 }, ifFalse: { lo: 0.5, hi: 0.5 } });
  assert.equal(degenerate.degenerate, true);
});

test('probe planning gates on open hypothesis and budget; drop releases committed cost', () => {
  const { state, campaign, hyps } = opened({ budget: { rounds: 6, costUnits: 20, staleRounds: 2 } });
  const planned = run(state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { costUnits: 15 }));
  assert.equal(planned.ok, true);
  const tooMuch = run(planned.state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { costUnits: 10 }));
  assert.equal(tooMuch.ok, false);
  assert.equal(tooMuch.error, 'WEIYANG_BUDGET_EXCEEDED');
  const nextAfterPlan = buildNextView(planned.state, campaign.id);
  assert.equal(nextAfterPlan.mode, 'probe');
  assert.equal(nextAfterPlan.topProbe.id, planned.id);
  assert.equal(nextAfterPlan.budget.plannedCost, 15);
  const dropped = run(planned.state, 'probe.drop', { probeId: planned.id, reason: '环境暂不可用' });
  assert.equal(dropped.ok, true);
  assert.equal(buildNextView(dropped.state, campaign.id).budget.plannedCost, 0);
  const replanned = run(dropped.state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { costUnits: 10 }));
  assert.equal(replanned.ok, true);
  const retired = run(replanned.state, 'hypothesis.update', { hypothesisId: hyps[0].id, status: 'retired', reason: '预算转向' });
  assert.equal(retired.ok, true);
  const blocked = run(retired.state, 'probe.plan', planArgs(campaign.id, hyps[0].id));
  assert.equal(blocked.ok, false);
});

test('probe order follows plan registration, not cost, speed or risk', () => {
  const { state, campaign, hyps } = opened({ budget: { rounds: 6, costUnits: 40, staleRounds: 2 } });
  const first = run(state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { question: '先登记但成本更高的探针', costUnits: 20 }));
  assert.equal(first.ok, true);
  const second = run(first.state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { question: '后登记但成本更低的探针', costUnits: 1 }));
  assert.equal(second.ok, true);
  const next = buildNextView(second.state, campaign.id);
  assert.deepEqual(next.plannedProbes.map((probe) => probe.id), [first.id, second.id]);
  assert.equal(next.topProbe.id, first.id);
  assert.equal(Object.hasOwn(next.topProbe, 'priority'), false);
  assert.equal(Object.hasOwn(next.plannedProbes[0], 'priority'), false);
  assert.equal(Object.hasOwn(next.plannedProbes[0], 'discrimination'), false);
  const rendered = renderMap(buildMapView());
  assert.match(rendered, /按登记顺序|不按成本或速度/);
});

test('probe.result updates belief from the current range, records direction, and refuses re-use', () => {
  const { state, campaign, hyps } = opened();
  const planned = run(state, 'probe.plan', planArgs(campaign.id, hyps[0].id));
  const result = run(planned.state, 'probe.result', {
    probeId: planned.id,
    observation: 'A 的增益为 12%',
    source: '本地合成测试',
    access: 'direct',
    quality: 'moderate',
    likelihood: { ifTrue: { lo: 0.8, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.2 } },
  });
  assert.equal(result.ok, true);
  assert.equal(result.extra.update.direction, 'supports');
  const hyp = result.state.hypotheses[hyps[0].id];
  assert.equal(hyp.beliefHistory.length, 1);
  assert.ok(hyp.belief.lo > hyp.prior.hi);
  assert.equal(result.next.mode, 'plan-probe');
  const again = run(result.state, 'probe.result', {
    probeId: planned.id,
    observation: '重复',
    source: 'x',
    access: 'direct',
    quality: 'weak',
    likelihood: { ifTrue: { lo: 0.5, hi: 0.5 }, ifFalse: { lo: 0.5, hi: 0.5 } },
  });
  assert.equal(again.ok, false);
});

test('cycles drive stale and budget modes without silently closing', () => {
  const { state, campaign } = opened({ budget: { rounds: 2, costUnits: 20, staleRounds: 1 } });
  const first = run(state, 'cycle', { campaignId: campaign.id, learned: '没有新增信息', newSubstantive: false, nextStep: '换探针' });
  assert.equal(first.ok, true);
  assert.equal(first.state.campaigns[campaign.id].staleStreak, 1);
  assert.equal(first.next.mode, 'stale-limit');
  const second = run(first.state, 'cycle', { campaignId: campaign.id, learned: '仍然没有', newSubstantive: false, nextStep: '移交' });
  assert.equal(second.state.campaigns[campaign.id].cycles, 2);
  assert.equal(second.next.mode, 'budget-exhausted');
  const third = run(second.state, 'cycle', { campaignId: campaign.id, learned: '实质发现', newSubstantive: true, nextStep: '继续' });
  assert.equal(third.state.campaigns[campaign.id].cycles, 3);
  assert.equal(third.state.campaigns[campaign.id].staleStreak, 0);
});

test('decision requires status quo, objection disposition, and compensation for irreversible choice', () => {
  const { state, campaign, hyps } = opened();
  const objection = run(state, 'contest', {
    campaignId: campaign.id, targetType: 'hypothesis', targetId: hyps[0].id,
    strongestObjection: '样本量不足，可能只是噪声', basis: '暂未做功效分析', status: 'open', reviewer: 'self',
  });
  assert.equal(objection.ok, true);
  const noBaseline = run(objection.state, 'decision', decisionArgs(campaign.id, {
    options: [
      { label: '探针 A', action: '跑 A', costUnits: 5, risk: 'medium', reversible: true, statusQuo: false },
      { label: '探针 C', action: '跑 C', costUnits: 7, risk: 'low', reversible: true, statusQuo: false },
    ],
  }));
  assert.equal(noBaseline.ok, false);
  const missingDisposition = run(objection.state, 'decision', decisionArgs(campaign.id));
  assert.equal(missingDisposition.ok, false);
  assert.equal(missingDisposition.error, 'WEIYANG_GATE_BLOCKED');
  const irreversible = run(objection.state, 'decision', decisionArgs(campaign.id, {
    options: [
      { label: '现状基线', action: '继续用 B', costUnits: 0, risk: 'low', reversible: true, statusQuo: true },
      { label: '探针 A', action: '不可逆删除', costUnits: 5, risk: 'high', reversible: false, statusQuo: false },
    ],
    objectionDisposition: [{ contestId: objection.id, disposition: 'accepted', note: '作为已知限制' }],
  }));
  assert.equal(irreversible.ok, false);
  const good = run(objection.state, 'decision', decisionArgs(campaign.id, {
    objectionDisposition: [{ contestId: objection.id, disposition: 'accepted', note: '作为已知限制' }],
  }));
  assert.equal(good.ok, true);
  assert.equal(good.record.chosenOption.statusQuo, false);
  assert.equal(good.next.latestDecisionId, good.id);
  assert.equal(good.state.contests[objection.id].status, 'addressed');
  assert.equal(good.state.contests[objection.id].resolvedByDecisionId, good.id);
  assert.equal(good.next.openObjections.length, 0);
  assert.equal(good.next.mode, 'plan-probe');
  assert.match(renderBrief(buildBriefView(good.state, campaign.id)), /异议处置/);
});

test('forecasts resolve once and calibration uses only resolved forecasts', () => {
  const { state, campaign } = opened();
  const fc1 = run(state, 'forecast', {
    campaignId: campaign.id, question: '探针会显示 >10% 增益', probability: 0.7,
    resolutionCriteria: '双盲小样本结果 >10%', resolveBy: '本轮结束', owner: 'lead',
  });
  assert.equal(fc1.ok, true);
  const fc2 = run(fc1.state, 'forecast', {
    campaignId: campaign.id, question: '基线会被击败', probability: 0.3,
    resolutionCriteria: '同条件下的双盲比较', resolveBy: '下一轮', owner: 'lead',
  });
  assert.equal(fc2.next.mode, 'plan-probe');
  const res1 = run(fc2.state, 'forecast.resolve', { forecastId: fc1.id, outcome: true, evidence: '结果 12%', resolvedBy: 'lead' });
  assert.equal(res1.ok, true);
  const replayResolve = run(res1.state, 'forecast.resolve', { forecastId: fc1.id, outcome: true, evidence: '重复', resolvedBy: 'lead' });
  assert.equal(replayResolve.ok, false);
  const res2 = run(res1.state, 'forecast.resolve', { forecastId: fc2.id, outcome: false, evidence: '基线仍更好', resolvedBy: 'lead' });
  const cal = calibrationSummary(Object.values(res2.state.forecasts).map((fc) => ({ probability: fc.probability, outcome: fc.outcome })));
  assert.equal(cal.n, 2);
  assert.equal(cal.brier, 0.09);
  assert.equal(cal.baseRate, 0.5);
  assert.equal(cal.baseRateBrier, 0.25);
  assert.equal(cal.skillScore, 0.64);
});

test('forge registers reusable instruments with unique names and limits', () => {
  const { state, campaign } = opened();
  const inst = run(state, 'forge', {
    campaignId: campaign.id, name: '小样本探针脚本', purpose: '复现 B 的基线',
    interface: 'node probe.mjs --input x', use: '只跑本地合成数据', costUnits: 1, latency: 'fast',
    status: 'prototype', verification: '单元测试通过，尚未在真实数据上验证', limits: ['只覆盖小样本'], owner: 'lead',
  });
  assert.equal(inst.ok, true);
  const dup = run(inst.state, 'forge', {
    name: ' 小样本探针脚本 ', purpose: 'x', interface: 'x', use: 'x', costUnits: 1, latency: 'fast',
    status: 'idea', verification: 'x', limits: ['x'], owner: 'lead',
  });
  assert.equal(dup.ok, false);
  const second = run(inst.state, 'campaign.open', campaignArgs({ title: '另一个战役' }));
  assert.equal(second.ok, true);
  const cross = run(second.state, 'probe.plan', planArgs(second.id, second.hypotheses[0].id, { instrumentId: inst.id }));
  assert.equal(cross.ok, false);
  assert.match(cross.message, /专属工具/);
});

test('brief and handoff automatically carry open objections, planned probes, budget and calibration', () => {
  const { state, campaign, hyps } = opened();
  const objection = run(state, 'contest', {
    campaignId: campaign.id, targetType: 'hypothesis', targetId: hyps[0].id,
    strongestObjection: '替代解释：增益来自选择偏差', basis: '尚无盲法', status: 'open', reviewer: 'fresh', reviewNote: 'fresh-read synthetic',
  });
  const planned = run(objection.state, 'probe.plan', planArgs(campaign.id, hyps[0].id));
  const brief = buildBriefView(planned.state, campaign.id);
  assert.ok(brief);
  const text = renderBrief(brief);
  assert.match(text, /替代解释/);
  assert.match(text, /小样本探针/);
  assert.match(text, /边界：以上均为调用者自报/);
  const handoff = run(planned.state, 'handoff', { campaignId: campaign.id, recipient: 'next-agent', nextAction: '运行探针并复核替代解释' });
  assert.equal(handoff.ok, true);
  assert.equal(handoff.record.openItems.openObjections.length, 1);
  assert.equal(handoff.record.openItems.plannedProbes.length, 1);
  assert.equal(handoff.record.openItems.budget.plannedCost, 5);
  const brief2 = buildBriefView(handoff.state, campaign.id);
  assert.match(renderBrief(brief2), /最近交接/);
});

test('handoff snapshot is self-contained for forecasts, decisions, instruments and campaign context', () => {
  const { state, campaign, hyps } = opened();
  const planned = run(state, 'probe.plan', planArgs(campaign.id, hyps[0].id));
  const forecast = run(planned.state, 'forecast', {
    campaignId: campaign.id, question: 'A 会显示增益', probability: 0.6,
    resolutionCriteria: '预注册小样本比较', resolveBy: '下一轮', owner: 'lead',
  });
  const decision = run(forecast.state, 'decision', decisionArgs(campaign.id));
  const instrument = run(decision.state, 'forge', {
    campaignId: campaign.id, name: '交接快照仪器', purpose: '验证快照自包含', interface: 'node probe.mjs',
    use: '只读演示', costUnits: 1, latency: 'fast', status: 'prototype', verification: '本地冒烟',
    limits: ['合成数据'], owner: 'lead',
  });
  const handoff = run(instrument.state, 'handoff', {
    campaignId: campaign.id, recipient: 'next-agent', nextAction: '先复核预测与绊线再继续',
  });
  assert.equal(handoff.ok, true);
  const items = handoff.record.openItems;
  assert.equal(items.openForecasts.length, 1);
  assert.equal(items.openForecasts[0].id, forecast.id);
  assert.equal(items.openForecastCount, 1);
  assert.equal(items.latestDecision.id, decision.id);
  assert.equal(items.latestDecision.tripwires[0].signal, '两次结果都落在预测之外');
  assert.ok(items.instruments.some((item) => item.id === instrument.id && item.name === '交接快照仪器'));
  assert.ok(items.probes.some((item) => item.id === planned.id));
  assert.equal(items.campaign.baseline, campaign.baseline);
  assert.ok(items.hypotheses.length >= 2);
});

test('campaign lifecycle transitions are explicit and map/render stay readable', () => {
  const { state, campaign } = opened();
  assert.equal(run(state, 'campaign.update', { campaignId: campaign.id, action: 'pause', note: '等数据' }).next.mode, 'paused');
  const paused = run(state, 'campaign.update', { campaignId: campaign.id, action: 'pause', note: '等数据' }).state;
  const invalid = run(paused, 'campaign.update', { campaignId: campaign.id, action: 'pause', note: '重复' });
  assert.equal(invalid.ok, false);
  const closed = run(paused, 'campaign.update', { campaignId: campaign.id, action: 'close', note: '收束' });
  assert.equal(closed.next.mode, 'closed');
  const reopened = run(closed.state, 'campaign.update', { campaignId: campaign.id, action: 'reopen', note: '新证据' });
  assert.equal(reopened.next.mode, 'plan-probe');
  const map = buildMapView();
  assert.match(renderMap(map), /probe.drop/);
  assert.match(renderMap(map), /requestId/);
  const normalized = normalizeState(JSON.parse(JSON.stringify(reopened.state)));
  assert.equal(normalized.version, 1);
  assert.throws(() => normalizeState({ version: 1 }), /WEIYANG_LEDGER_INVALID/);
});

test('budget extensions require an explicit, recorded amendBudget and never reset history', () => {
  const { state, campaign, hyps } = opened({ budget: { rounds: 1, costUnits: 6, staleRounds: 1 } });
  const planned = run(state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { costUnits: 5 }));
  assert.equal(planned.ok, true);
  const cyc = run(planned.state, 'cycle', { campaignId: campaign.id, learned: '未获得新信息', newSubstantive: false, blockers: ['等待环境'], nextStep: '交接' });
  assert.equal(cyc.next.mode, 'budget-exhausted');
  const blockedPlan = run(cyc.state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { costUnits: 1 }));
  assert.equal(blockedPlan.ok, false);
  assert.equal(blockedPlan.error, 'WEIYANG_BUDGET_EXCEEDED');
  const amend = run(cyc.state, 'campaign.update', {
    campaignId: campaign.id, action: 'amendBudget', note: '用户同意追加一轮，因为探针已在跑',
    budget: { rounds: 3, costUnits: 20, staleRounds: 2 },
  });
  assert.equal(amend.ok, true);
  assert.equal(amend.record.budget.rounds, 3);
  assert.equal(amend.record.budgetHistory.length, 1);
  assert.equal(amend.record.budgetHistory[0].note, '用户同意追加一轮，因为探针已在跑');
  assert.equal(amend.next.mode, 'probe');
  const allowedPlan = run(amend.state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { costUnits: 1 }));
  assert.equal(allowedPlan.ok, true);
  const shrink = run(amend.state, 'campaign.update', {
    campaignId: campaign.id, action: 'amendBudget', note: '试图下调', budget: { rounds: 2, costUnits: 20, staleRounds: 2 },
  });
  assert.equal(shrink.ok, false);
  const wrongAction = run(amend.state, 'campaign.update', {
    campaignId: campaign.id, action: 'pause', note: '暂停', budget: { rounds: 4, costUnits: 20, staleRounds: 2 },
  });
  assert.equal(wrongAction.ok, false);
  const closed = run(amend.state, 'campaign.update', { campaignId: campaign.id, action: 'close', note: '收束' });
  const closedAmend = run(closed.state, 'campaign.update', {
    campaignId: campaign.id, action: 'amendBudget', note: '关闭后追加', budget: { rounds: 4, costUnits: 20, staleRounds: 2 },
  });
  assert.equal(closedAmend.ok, false);
});

test('decision gating output remains clean when no open objections exist', () => {
  const { state, campaign } = opened();
  const good = run(state, 'decision', decisionArgs(campaign.id));
  assert.equal(good.ok, true);
  const bad = run(state, 'decision', decisionArgs(campaign.id, { objectionDisposition: [{ contestId: 'obj-nope', disposition: 'accepted', note: 'x' }] }));
  assert.equal(bad.ok, false);
});

test('prototype-like IDs never resolve as records, pass phantom references, or pollute Object.prototype', () => {
  const { state, campaign, hyps } = opened();
  const dangerous = ['__proto__', 'constructor', 'prototype', 'toString'];
  for (const id of dangerous) {
    const updated = run(state, 'hypothesis.update', { hypothesisId: id, status: 'open', reason: 'probe' });
    assert.equal(updated.ok, false);
    const dropped = run(state, 'probe.drop', { probeId: id, reason: 'probe' });
    assert.equal(dropped.ok, false);
    const resolved = run(state, 'forecast.resolve', { forecastId: id, outcome: true, evidence: 'x', resolvedBy: 'lead' });
    assert.equal(resolved.ok, false);
    const forgedProbe = run(state, 'probe.plan', planArgs(campaign.id, hyps[0].id, { instrumentId: id }));
    assert.equal(forgedProbe.ok, false);
    const forgedForecast = run(state, 'forecast', {
      linkedHypothesisId: id, question: 'x', probability: 0.5, resolutionCriteria: 'x', resolveBy: 'x', owner: 'lead',
    });
    assert.equal(forgedForecast.ok, false);
    const forgedInstrument = run(state, 'contest', {
      campaignId: campaign.id, targetType: 'instrument', targetId: id,
      strongestObjection: 'x', basis: 'x', status: 'open', reviewer: 'self',
    });
    assert.equal(forgedInstrument.ok, false);
  }
  assert.equal(Object.hasOwn(Object.prototype, 'status'), false);
  assert.equal(Object.hasOwn(Object.prototype, 'statusReason'), false);
  assert.equal(Object.hasOwn(Object.prototype, 'statusHistory'), false);
  const forgedState = JSON.parse(JSON.stringify(state));
  forgedState.hypotheses[hyps[0].id].campaignId = '__proto__';
  assert.throws(() => normalizeState(forgedState), /WEIYANG_LEDGER_INVALID/);
  const fixture = opened();
  const planned = run(fixture.state, 'probe.plan', planArgs(fixture.campaign.id, fixture.hyps[0].id));
  const badHistory = structuredClone(planned.state);
  badHistory.hypotheses[fixture.hyps[0].id].beliefHistory = [null];
  assert.throws(() => normalizeState(badHistory), /WEIYANG_LEDGER_INVALID/);
});
