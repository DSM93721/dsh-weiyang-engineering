// Pure state transitions and deterministic decision aids for the Weiyang
// inquiry kernel. No filesystem or DSH imports here; storage lives in store.js.
import { randomUUID } from 'node:crypto';

export const VERSION = '0.1.0';
export const LOOP = ['布势', '探针', '取证', '对辩', '取舍', '交接'];
export const WRITE_OPS = [
  'campaign.open', 'campaign.update', 'hypothesis.add', 'hypothesis.update',
  'probe.plan', 'probe.drop', 'probe.result', 'contest', 'decision', 'forge',
  'forecast', 'forecast.resolve', 'cycle', 'handoff',
];
export const READ_ONLY_OPS = ['map', 'status', 'next', 'brief'];
export const MAPS = ['campaigns', 'hypotheses', 'probes', 'contests', 'decisions', 'instruments', 'forecasts', 'cycles', 'handoffs', 'requests'];

const ID_PREFIX = {
  'campaign.open': 'camp-',
  'hypothesis.add': 'hyp-',
  'probe.plan': 'probe-',
  contest: 'obj-',
  decision: 'dec-',
  forge: 'inst-',
  forecast: 'fc-',
  cycle: 'cycle-',
  handoff: 'handoff-',
};

export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonicalize(value[key]);
    return out;
  }
  return value;
}

export function initialState() {
  return {
    version: 1,
    order: 0,
    campaigns: {},
    hypotheses: {},
    probes: {},
    contests: {},
    decisions: {},
    instruments: {},
    forecasts: {},
    cycles: {},
    handoffs: {},
    requests: {},
  };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1) throw new Error('WEIYANG_LEDGER_INVALID');
  if (!Number.isInteger(raw.order) || raw.order < 0) throw new Error('WEIYANG_LEDGER_INVALID');
  for (const map of MAPS) {
    if (!raw[map] || typeof raw[map] !== 'object' || Array.isArray(raw[map])) throw new Error('WEIYANG_LEDGER_INVALID');
  }
  // The ledger is our own format, so validate the semantic fields required by
  // every view. Otherwise syntactically valid but malformed JSON could make a
  // broken campaign look like an empty or healthy one.
  const invalid = () => { throw new Error('WEIYANG_LEDGER_INVALID'); };
  const isObj = (value) => value && typeof value === 'object' && !Array.isArray(value);
  const isNum = (value) => typeof value === 'number' && Number.isFinite(value);
  const needStr = (value) => { if (typeof value !== 'string' || !value) invalid(); };
  const needStrs = (value, { nonEmpty = false } = {}) => {
    if (!Array.isArray(value) || (nonEmpty && value.length === 0) || value.some((item) => typeof item !== 'string' || !item)) invalid();
  };
  const needRange = (value) => {
    if (!isObj(value) || !isNum(value.lo) || !isNum(value.hi) || value.lo < 0 || value.hi > 1 || value.lo > value.hi) invalid();
  };
  const needRecord = (map, key, idField = 'id') => {
    const item = raw[map][key];
    if (!isObj(item) || (idField && item.id !== key)) invalid();
    return item;
  };
  const campaignExists = (id) => typeof id === 'string' && Object.hasOwn(raw.campaigns, id);

  for (const [key, campaign] of Object.entries(raw.campaigns)) {
    needRecord('campaigns', key);
    for (const field of ['title', 'question', 'stakes', 'baseline', 'owner']) needStr(campaign[field]);
    for (const field of ['nonGoals', 'successCriteria', 'falsifiers']) needStrs(campaign[field], { nonEmpty: true });
    if (!['active', 'paused', 'closed'].includes(campaign.status)) invalid();
    if (!Number.isInteger(campaign.cycles) || campaign.cycles < 0) invalid();
    if (!Number.isInteger(campaign.staleStreak) || campaign.staleStreak < 0) invalid();
    if (!isNum(campaign.order)) invalid();
    if (!isObj(campaign.budget) || !Number.isInteger(campaign.budget.rounds) || campaign.budget.rounds < 1
      || !Number.isInteger(campaign.budget.costUnits) || campaign.budget.costUnits < 1
      || !Number.isInteger(campaign.budget.staleRounds) || campaign.budget.staleRounds < 1
      || campaign.budget.staleRounds > campaign.budget.rounds) invalid();
  }
  for (const [key, hyp] of Object.entries(raw.hypotheses)) {
    needRecord('hypotheses', key);
    if (!campaignExists(hyp.campaignId)) invalid();
    needStr(hyp.claim); needStr(hyp.falsifier);
    if (!['primary', 'rival', 'null', 'subsidiary'].includes(hyp.role)) invalid();
    if (!['open', 'weakened', 'dormant', 'retired'].includes(hyp.status)) invalid();
    needRange(hyp.prior); needRange(hyp.belief);
    if (!Array.isArray(hyp.beliefHistory) || !isNum(hyp.order)) invalid();
    for (const update of hyp.beliefHistory) {
      if (!isObj(update) || !isObj(update.likelihood)) invalid();
      needStr(update.probeId);
      needRange(update.prior); needRange(update.posterior);
      needRange(update.likelihood.ifTrue); needRange(update.likelihood.ifFalse);
      needStr(update.direction);
      if (!isNum(update.order)) invalid();
      if (update.at !== undefined) needStr(update.at);
      if (update.bySession !== null && update.bySession !== undefined) needStr(update.bySession);
      if (update.degenerate !== undefined && typeof update.degenerate !== 'boolean') invalid();
      if (update.warning !== undefined) needStr(update.warning);
    }
  }
  for (const [key, probe] of Object.entries(raw.probes)) {
    needRecord('probes', key);
    if (!campaignExists(probe.campaignId)) invalid();
    if (!['planned', 'done', 'dropped'].includes(probe.status)) invalid();
    needStr(probe.question); needStr(probe.stopIf);
    if (!isObj(probe.predictions)) invalid();
    needStr(probe.predictions.ifTrue); needStr(probe.predictions.ifFalse);
    if (!isNum(probe.costUnits)) invalid();
    if (!isNum(probe.order)) invalid();
    if (probe.status === 'done') {
      if (!isObj(probe.likelihood)) invalid();
      needRange(probe.likelihood.ifTrue); needRange(probe.likelihood.ifFalse);
      needRange(probe.priorBefore); needRange(probe.posteriorAfter);
      for (const field of ['observation', 'source', 'access', 'quality', 'direction']) needStr(probe[field]);
    }
  }
  for (const [key, contest] of Object.entries(raw.contests)) {
    needRecord('contests', key);
    if (!campaignExists(contest.campaignId)) invalid();
    if (!['open', 'addressed', 'conceded'].includes(contest.status)) invalid();
    if (!['campaign', 'hypothesis', 'probe', 'instrument', 'decision'].includes(contest.targetType)) invalid();
    for (const field of ['targetId', 'strongestObjection', 'basis', 'reviewer']) needStr(contest[field]);
    if (contest.response !== null && contest.response !== undefined) needStr(contest.response);
    if (contest.reviewNote !== null && contest.reviewNote !== undefined) needStr(contest.reviewNote);
    if (!isNum(contest.order)) invalid();
  }
  for (const [key, decision] of Object.entries(raw.decisions)) {
    needRecord('decisions', key);
    if (!campaignExists(decision.campaignId)) invalid();
    for (const field of ['question', 'chosen', 'rationale', 'stopLine', 'reviewTrigger', 'owner']) needStr(decision[field]);
    if (!Array.isArray(decision.tripwires) || decision.tripwires.length === 0) invalid();
    for (const trip of decision.tripwires) {
      if (!isObj(trip)) invalid();
      for (const field of ['signal', 'response', 'owner']) needStr(trip[field]);
    }
    if (decision.objectionDisposition !== undefined) {
      if (!Array.isArray(decision.objectionDisposition)) invalid();
      for (const item of decision.objectionDisposition) {
        if (!isObj(item) || !['accepted', 'rejected', 'overridden'].includes(item.disposition)) invalid();
        needStr(item.contestId); needStr(item.note);
      }
    }
    if (!isNum(decision.order)) invalid();
  }
  for (const [key, inst] of Object.entries(raw.instruments)) {
    needRecord('instruments', key);
    if (inst.campaignId !== null && inst.campaignId !== undefined && !campaignExists(inst.campaignId)) invalid();
    for (const field of ['name', 'purpose', 'interface', 'use', 'status', 'verification', 'owner']) needStr(inst[field]);
    needStrs(inst.limits, { nonEmpty: true });
    if (!isNum(inst.costUnits) || !isNum(inst.order)) invalid();
  }
  for (const [key, fc] of Object.entries(raw.forecasts)) {
    needRecord('forecasts', key);
    if (fc.campaignId !== null && fc.campaignId !== undefined && !campaignExists(fc.campaignId)) invalid();
    if (!['open', 'resolved'].includes(fc.status)) invalid();
    for (const field of ['question', 'resolutionCriteria', 'resolveBy', 'owner']) needStr(fc[field]);
    if (!isNum(fc.probability) || fc.probability < 0 || fc.probability > 1 || !isNum(fc.order)) invalid();
    if (fc.status === 'resolved') {
      if (typeof fc.outcome !== 'boolean' || !isNum(fc.brier)) invalid();
      needStr(fc.evidence); needStr(fc.resolvedBy);
    }
  }
  for (const [key, cyc] of Object.entries(raw.cycles)) {
    needRecord('cycles', key);
    if (!campaignExists(cyc.campaignId)) invalid();
    needStr(cyc.learned); needStr(cyc.nextStep);
    if (typeof cyc.newSubstantive !== 'boolean' || !isNum(cyc.order)) invalid();
  }
  for (const [key, handoff] of Object.entries(raw.handoffs)) {
    needRecord('handoffs', key);
    if (!campaignExists(handoff.campaignId)) invalid();
    needStr(handoff.recipient); needStr(handoff.nextAction);
    if (!isNum(handoff.order)) invalid();
  }
  for (const [key, request] of Object.entries(raw.requests)) {
    if (!isObj(request) || !isStrOrEmpty(request.op) || typeof request.payloadHash !== 'string' || !isObj(request.response)) invalid();
  }
  return raw;
}

function isStrOrEmpty(value) {
  return typeof value === 'string';
}

function cleanKey(value) {
  return String(value).normalize('NFKC').replace(/[\p{Cf}\u2800]/gu, '').trim().toLowerCase().replace(/\s+/gu, ' ');
}

function hasContent(value) {
  return typeof value === 'string' && value.replace(/[\s\p{Cf}\p{M}\u2800]/gu, '').length > 0;
}

function round6(value) {
  return Math.round((value + Number.EPSILON) * 1e6) / 1e6;
}

function round3(value) {
  return Math.round((value + Number.EPSILON) * 1e3) / 1e3;
}

function fail(error, message, extra = {}) {
  return { ok: false, error, message, ...extra };
}

function shape(message) {
  return fail('WEIYANG_INVALID_INPUT', message);
}

function notFound(message) {
  return fail('WEIYANG_NOT_FOUND', message);
}

function gate(message) {
  return fail('WEIYANG_GATE_BLOCKED', message);
}

function budgetExceeded(message) {
  return fail('WEIYANG_BUDGET_EXCEEDED', message);
}

function nextOrder(state) {
  state.order = (state.order || 0) + 1;
  return state.order;
}

function stamp(sessionId, now) {
  return { bySession: sessionId || null, createdAt: new Date(now).toISOString() };
}

function newId(prefix) {
  return `${prefix}${randomUUID()}`;
}

function ensureUnique(values, label, { allowEmpty = false } = {}) {
  if (!Array.isArray(values)) return shape(`${label} must be an array.`);
  if (values.length === 0 && !allowEmpty) return shape(`${label} must not be empty.`);
  const seen = new Set();
  for (const value of values) {
    if (!hasContent(value)) return shape(`${label} contains an empty or invisible-only item.`);
    const key = cleanKey(value);
    if (seen.has(key)) return shape(`${label} contains a duplicate after normalization: ${String(value).slice(0, 80)}`);
    seen.add(key);
  }
  return null;
}

function ensureMeaningfulStrings(value, path = 'args') {
  if (typeof value === 'string') {
    if (!hasContent(value)) return shape(`${path} must contain visible text.`);
    return null;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const problem = ensureMeaningfulStrings(value[index], `${path}[${index}]`);
      if (problem) return problem;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const problem = ensureMeaningfulStrings(child, `${path}.${key}`);
      if (problem) return problem;
    }
  }
  return null;
}

function validRange(range, label) {
  if (!range || !Number.isFinite(range.lo) || !Number.isFinite(range.hi)) return shape(`${label} needs finite lo/hi.`);
  if (range.lo < 0 || range.hi > 1 || range.lo > range.hi) return shape(`${label} must satisfy 0 ≤ lo ≤ hi ≤ 1.`);
  return null;
}

function campaignOf(state, campaignId) {
  return ownValue(state.campaigns, campaignId) || null;
}

function ownValue(map, key) {
  return map && typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : null;
}

function requireCampaign(state, campaignId) {
  const campaign = campaignOf(state, campaignId);
  if (!campaign) return { error: notFound(`找不到 campaign ${campaignId}。`) };
  return { campaign };
}

function campaignHypotheses(state, campaignId) {
  return Object.values(state.hypotheses).filter((item) => item.campaignId === campaignId);
}

export function bayesRange(prior, likelihood) {
  const pLow = prior.lo;
  const pHigh = prior.hi;
  const aLow = likelihood.ifTrue.lo;
  const aHigh = likelihood.ifTrue.hi;
  const bLow = likelihood.ifFalse.lo;
  const bHigh = likelihood.ifFalse.hi;
  const values = [];
  for (const p of [pLow, pHigh]) {
    for (const a of [aLow, aHigh]) {
      for (const b of [bLow, bHigh]) {
        const denom = p * a + (1 - p) * b;
        if (denom > 0) values.push((p * a) / denom);
      }
    }
  }
  if (values.length === 0) {
    return { lo: round6(pLow), hi: round6(pHigh), degenerate: true, warning: 'No defined Bayesian update for these endpoints; prior kept.' };
  }
  const lo = round6(Math.min(...values));
  const hi = round6(Math.max(...values));
  let direction = 'inconclusive';
  if (lo > prior.hi + 1e-9) direction = 'supports';
  else if (hi < prior.lo - 1e-9) direction = 'weakens';
  else if (Math.abs(lo - prior.lo) < 1e-9 && Math.abs(hi - prior.hi) < 1e-9) direction = 'no-change';
  return { lo, hi, degenerate: false, direction };
}

function validLikelihood(likelihood) {
  const p1 = validRange(likelihood?.ifTrue, 'likelihood.ifTrue');
  if (p1) return p1;
  const p2 = validRange(likelihood?.ifFalse, 'likelihood.ifFalse');
  if (p2) return p2;
  if (likelihood.ifTrue.hi === 0 && likelihood.ifFalse.hi === 0) return shape('likelihood cannot be zero under both hypotheses.');
  return null;
}

function calibrationFromState(state, campaignId = null) {
  const forecasts = Object.values(state.forecasts)
    .filter((fc) => fc.status === 'resolved' && (!campaignId || fc.campaignId === campaignId));
  return calibrationSummary(forecasts.map((fc) => ({ probability: fc.probability, outcome: fc.outcome })));
}

export function calibrationSummary(items) {
  const n = items.length;
  if (!n) {
    return { n: 0, brier: null, baseRate: null, baseRateBrier: null, skillScore: null, meanProbability: null, observedFrequency: null, note: '暂无已结算预测；Brier 只能在自报结果后计算。' };
  }
  const brier = items.reduce((sum, item) => sum + (item.probability - (item.outcome ? 1 : 0)) ** 2, 0) / n;
  const baseRate = items.reduce((sum, item) => sum + (item.outcome ? 1 : 0), 0) / n;
  const baseRateBrier = items.reduce((sum, item) => sum + (baseRate - (item.outcome ? 1 : 0)) ** 2, 0) / n;
  const meanProbability = items.reduce((sum, item) => sum + item.probability, 0) / n;
  return {
    n,
    brier: round6(brier),
    baseRate: round6(baseRate),
    baseRateBrier: round6(baseRateBrier),
    skillScore: baseRateBrier > 0 ? round6(1 - brier / baseRateBrier) : null,
    meanProbability: round6(meanProbability),
    observedFrequency: round6(baseRate),
    note: '预测结算与结果均为自报；Brier 衡量这个样本上的概率质量，不是真实智力、真理或独立验证。',
  };
}

function openContests(state, campaignId) {
  return Object.values(state.contests).filter((contest) => contest.campaignId === campaignId && contest.status === 'open');
}

function probeCost(state, campaignId, statuses) {
  return Object.values(state.probes)
    .filter((probe) => probe.campaignId === campaignId && statuses.includes(probe.status))
    .reduce((sum, probe) => sum + probe.costUnits, 0);
}

function defaultCampaign(state) {
  const all = Object.values(state.campaigns).sort((a, b) => b.order - a.order);
  return all.find((campaign) => campaign.status === 'active')
    || all.find((campaign) => campaign.status === 'paused')
    || all[0]
    || null;
}

export function buildNextView(state, campaignId = null) {
  const campaign = campaignId ? campaignOf(state, campaignId) : defaultCampaign(state);
  if (!campaign) {
    if (campaignId) return null;
    return {
      campaignId: null,
      title: null,
      mode: 'idle',
      reason: '还没有未央战役；先调用 campaign.open 建立问题、现状基线、竞争假设与预算。',
      budget: null,
      staleStreak: 0,
      openObjections: [],
      plannedProbes: [],
      topProbe: null,
      openHypotheses: [],
      calibration: calibrationSummary([]),
      tripwires: [],
      openForecasts: 0,
      nextAction: '调用 weiyang{op:"campaign.open"}；先 map 查字段。',
    };
  }
  const hyps = campaignHypotheses(state, campaign.id).sort((a, b) => a.role.localeCompare(b.role) || a.order - b.order);
  const openHyps = hyps.filter((hyp) => hyp.status === 'open');
  const planned = Object.values(state.probes)
    .filter((probe) => probe.campaignId === campaign.id && probe.status === 'planned')
    .sort((a, b) => a.order - b.order);
  const plannedCost = probeCost(state, campaign.id, ['planned']);
  const spentCost = probeCost(state, campaign.id, ['done']);
  const committedCost = plannedCost + spentCost;
  const remainingCost = campaign.budget.costUnits - committedCost;
  const objections = openContests(state, campaign.id).sort((a, b) => a.order - b.order);
  const latestDecision = Object.values(state.decisions)
    .filter((decision) => decision.campaignId === campaign.id)
    .sort((a, b) => b.order - a.order)[0] || null;
  const openForecasts = Object.values(state.forecasts).filter((fc) => fc.campaignId === campaign.id && fc.status === 'open').length;
  const calibration = calibrationFromState(state, campaign.id);
  const roundsExhausted = campaign.cycles >= campaign.budget.rounds;
  const costExhausted = committedCost >= campaign.budget.costUnits;
  const staleLimitReached = campaign.staleStreak >= campaign.budget.staleRounds;

  let mode = 'handoff';
  let reason = '';
  let nextAction = '';
  if (campaign.status === 'closed') {
    mode = 'closed';
    reason = '战役已关闭；保留为交接与校准档案。';
    nextAction = '若要继续，先 campaign.update{action:"reopen",note:"..."} 说明为何重开。';
  } else if (campaign.status === 'paused') {
    mode = 'paused';
    reason = '战役已暂停；不自动推进。';
    nextAction = '恢复前复核预算、开放假设与未决异议；用 campaign.update{action:"resume"} 写明理由。';
  } else if (roundsExhausted) {
    mode = 'budget-exhausted';
    reason = `轮次预算到达：${campaign.cycles}/${campaign.budget.rounds}。`;
    nextAction = '先写 cycle/brief 并交接或暂停；若要继续，用 campaign.update{action:"amendBudget",budget:{...},note:"权变理由"} 明示追加，不能静默续预算。';
  } else if (costExhausted && planned.length === 0) {
    mode = 'budget-exhausted';
    reason = `成本预算到达：${committedCost}/${campaign.budget.costUnits}，且没有已完成承诺的探针可收尾。`;
    nextAction = '先写 cycle/brief 并交接或暂停；若要继续，用 campaign.update{action:"amendBudget",budget:{...},note:"权变理由"} 明示追加，不能静默续预算。';
  } else if (staleLimitReached) {
    mode = 'stale-limit';
    reason = `连续 ${campaign.staleStreak} 轮无自报实质进展，达到停止线 ${campaign.budget.staleRounds}。`;
    nextAction = '回到方向评估：改轨、暂停或交接；不要换名重开同一目标。';
  } else if (objections.length > 0) {
    mode = 'contest';
    reason = `有 ${objections.length} 条未决异议；在取舍/交接前必须回应或明确承担。`;
    nextAction = `先处理 ${objections[0].id}：记录答复、让步或保留理由，再决定下一步。`;
  } else if (planned.length > 0) {
    mode = 'probe';
    reason = `有 ${planned.length} 个已计划探针；按计划登记顺序排列，不按成本或速度自动评分。`;
    nextAction = `执行当前计划中的 ${planned[0].id}；先固定预测，结果用 probe.result 记录。`;
  } else if (openHyps.length > 0) {
    mode = 'plan-probe';
    reason = '还有开放假设，但没有在跑探针；先设计一个可独立检验的探针。';
    nextAction = '用 probe.plan 写清 ifTrue/ifFalse 与停止条件；优先对照现状基线。';
  } else {
    mode = 'handoff';
    reason = '没有开放假设或已计划探针；适合收束、记录决定或交接。';
    nextAction = '用 decision 固定选择与绊线，或用 handoff 交接未决项。';
  }

  return {
    campaignId: campaign.id,
    title: campaign.title,
    status: campaign.status,
    mode,
    reason,
    nextAction,
    budget: {
      rounds: campaign.budget.rounds,
      cycles: campaign.cycles,
      costUnits: campaign.budget.costUnits,
      plannedCost,
      spentCost,
      committedCost,
      remainingCost,
      staleRounds: campaign.budget.staleRounds,
      staleStreak: campaign.staleStreak,
      roundsExhausted,
      costExhausted,
      staleLimitReached,
    },
    openObjections: objections.map((item) => ({ id: item.id, targetType: item.targetType, targetId: item.targetId, objection: item.strongestObjection, reviewer: item.reviewer })),
    plannedProbes: planned.map((probe) => ({
      id: probe.id, question: probe.question, hypothesisId: probe.hypothesisId, rivalId: probe.rivalId || null,
      costUnits: probe.costUnits,
    })),
    topProbe: planned[0] ? { id: planned[0].id, question: planned[0].question } : null,
    openHypotheses: openHyps.map((hyp) => ({ id: hyp.id, claim: hyp.claim, role: hyp.role, belief: hyp.belief, prior: hyp.prior })),
    calibration,
    openForecasts,
    tripwires: latestDecision ? latestDecision.tripwires.map((trip) => ({ ...trip, decisionId: latestDecision.id })) : [],
    latestDecisionId: latestDecision?.id || null,
  };
}

function renderBelief(range) {
  return `${round6(range.lo)}–${round6(range.hi)}`;
}

export function renderNext(view) {
  if (!view) return '未找到指定战役。';
  if (view.mode === 'idle') return `未央·下一步：idle\n${view.reason}\n${view.nextAction}`;
  const lines = [];
  lines.push(`未央·下一步 [${view.campaignId}] ${view.title}`);
  lines.push(`模式：${view.mode}｜${view.reason}`);
  if (view.budget) {
    lines.push(`预算：轮次 ${view.budget.cycles}/${view.budget.rounds}，成本 ${view.budget.committedCost}/${view.budget.costUnits}（已花 ${view.budget.spentCost}，已计划 ${view.budget.plannedCost}），停滞 ${view.budget.staleStreak}/${view.budget.staleRounds}`);
  }
  if (view.topProbe) lines.push(`当前计划中的探针：${view.topProbe.id} — ${view.topProbe.question}`);
  for (const probe of view.plannedProbes.slice(0, 4)) {
    lines.push(`  · ${probe.id} 预算成本=${probe.costUnits}: ${probe.question}`);
  }
  for (const hyp of view.openHypotheses.slice(0, 6)) {
    lines.push(`  · 假设 ${hyp.id} [${hyp.role}] 信念 ${renderBelief(hyp.belief)}: ${hyp.claim.slice(0, 140)}`);
  }
  for (const obj of view.openObjections) {
    lines.push(`  · 未决异议 ${obj.id} → ${obj.targetType}:${obj.targetId}: ${obj.objection.slice(0, 140)}`);
  }
  if (view.calibration?.n) lines.push(`校准：${view.calibration.n} 条已结算，Brier=${view.calibration.brier}，基线=${view.calibration.baseRateBrier}，skill=${view.calibration.skillScore}`);
  if (view.tripwires?.length) lines.push(`最近决定的绊线：${view.tripwires.map((trip) => trip.signal).join('；')}`);
  lines.push(`下一步：${view.nextAction}`);
  lines.push('边界：探针按计划登记顺序，不按成本或速度自动评分；信念更新只在给定似然区间内有效；记录均自报。');
  return lines.join('\n');
}

function recent(list, n) {
  return [...list].sort((a, b) => b.order - a.order).slice(0, n);
}

export function buildBriefView(state, campaignId) {
  const campaign = campaignOf(state, campaignId);
  if (!campaign) return null;
  const hyps = campaignHypotheses(state, campaignId).sort((a, b) => a.order - b.order);
  const probes = Object.values(state.probes).filter((probe) => probe.campaignId === campaignId).sort((a, b) => a.order - b.order);
  const contests = Object.values(state.contests).filter((item) => item.campaignId === campaignId).sort((a, b) => a.order - b.order);
  const decisions = Object.values(state.decisions).filter((item) => item.campaignId === campaignId).sort((a, b) => a.order - b.order);
  const cycles = Object.values(state.cycles).filter((item) => item.campaignId === campaignId).sort((a, b) => a.order - b.order);
  const handoffs = Object.values(state.handoffs).filter((item) => item.campaignId === campaignId).sort((a, b) => a.order - b.order);
  const instruments = Object.values(state.instruments).filter((item) => !item.campaignId || item.campaignId === campaignId).sort((a, b) => b.order - a.order);
  const forecasts = Object.values(state.forecasts).filter((item) => item.campaignId === campaignId).sort((a, b) => b.order - a.order);
  return {
    campaign,
    hypotheses: hyps,
    probes: recent(probes, 6),
    contests,
    decisions: recent(decisions, 3),
    cycles: recent(cycles, 6),
    handoffs: recent(handoffs, 2),
    instruments: instruments.slice(0, 6),
    forecasts,
    next: buildNextView(state, campaignId),
    calibration: calibrationFromState(state, campaignId),
  };
}

export function renderBrief(view) {
  if (!view) return '未找到指定战役。';
  const c = view.campaign;
  const lines = [];
  lines.push(`# 未央简报 · ${c.title}`);
  lines.push(`[${c.id}] 状态=${c.status}｜负责人=${c.owner}｜轮次=${c.cycles}/${c.budget.rounds}｜成本=${view.next.budget.committedCost}/${c.budget.costUnits}`);
  lines.push(`问题：${c.question}`);
  lines.push(`赌注：${c.stakes}`);
  lines.push(`最强现状基线：${c.baseline}`);
  lines.push(`成功判据：${c.successCriteria.join('；')}`);
  lines.push(`非目标：${c.nonGoals.join('；')}`);
  lines.push('## 竞争假设');
  for (const hyp of view.hypotheses) {
    lines.push(`- ${hyp.id} [${hyp.role}/${hyp.status}] 当前信念 ${renderBelief(hyp.belief)}（先验 ${renderBelief(hyp.prior)}）: ${hyp.claim}`);
    if (hyp.falsifier) lines.push(`  - 证伪条件：${hyp.falsifier}`);
    for (const update of (hyp.beliefHistory || []).slice(-2)) {
      lines.push(`  - 更新 ← ${update.probeId}: ${renderBelief(update.prior)} → ${renderBelief(update.posterior)}（${update.direction}）`);
    }
  }
  if (!view.hypotheses.length) lines.push('- 暂无');
  lines.push('## 探针与结果');
  for (const probe of view.probes) {
    lines.push(`- ${probe.id} [${probe.status}] ${probe.question}`);
    lines.push(`  - 预测：真→${probe.predictions.ifTrue}；假→${probe.predictions.ifFalse}`);
    lines.push(`  - 预算成本=${probe.costUnits}`);
    if (probe.observation) lines.push(`  - 观察：${probe.observation}`);
    if (probe.source) lines.push(`  - 来源/访问/质量：${probe.source}（${probe.access}/${probe.quality}）`);
    if (probe.posteriorAfter) lines.push(`  - 更新：${renderBelief(probe.priorBefore)} → ${renderBelief(probe.posteriorAfter)}（${probe.direction}）`);
  }
  if (!view.probes.length) lines.push('- 暂无');
  lines.push('## 对辩与异议');
  for (const item of view.contests) {
    lines.push(`- ${item.id} [${item.status}/${item.reviewer}] → ${item.targetType}:${item.targetId}`);
    lines.push(`  - 最强异议：${item.strongestObjection}`);
    if (item.response) lines.push(`  - 答复：${item.response}`);
  }
  if (!view.contests.length) lines.push('- 暂无');
  lines.push('## 决定与绊线');
  for (const decision of view.decisions) {
    lines.push(`- ${decision.id}: 选择「${decision.chosen}」— ${decision.rationale}`);
    lines.push(`  - 停止线：${decision.stopLine}；复核触发：${decision.reviewTrigger}`);
    for (const trip of decision.tripwires) lines.push(`  - 绊线：${trip.signal} → ${trip.response}（${trip.owner}）`);
    for (const item of decision.objectionDisposition || []) lines.push(`  - 异议处置 ${item.contestId}：${item.disposition} — ${item.note}`);
  }
  if (!view.decisions.length) lines.push('- 暂无');
  lines.push('## 自造工具与探针仪器');
  for (const item of view.instruments) lines.push(`- ${item.id} [${item.status}] ${item.name}：${item.purpose}；成本=${item.costUnits}；边界=${item.limits.join('；')}`);
  if (!view.instruments.length) lines.push('- 暂无');
  lines.push('## 预测与校准');
  const cal = view.calibration;
  lines.push(cal.n ? `- 已结算 ${cal.n} 条：Brier=${cal.brier}，基线 Brier=${cal.baseRateBrier}，skill=${cal.skillScore}，均概率=${cal.meanProbability}，实际频率=${cal.observedFrequency}` : `- ${cal.note}`);
  for (const fc of view.forecasts.slice(0, 6)) {
    lines.push(`  - ${fc.id} [${fc.status}] p=${fc.probability}：${fc.question}（判据：${fc.resolutionCriteria}；期限：${fc.resolveBy}）`);
    if (fc.status === 'resolved') lines.push(`    - 结果=${fc.outcome}，证据：${fc.evidence}`);
  }
  if (!view.forecasts.length) lines.push('- 暂无预测');
  lines.push('## 最近轮次');
  for (const cyc of view.cycles) lines.push(`- ${cyc.id}: newSubstantive=${cyc.newSubstantive}；学到：${cyc.learned}；下一步：${cyc.nextStep}`);
  if (!view.cycles.length) lines.push('- 暂无');
  lines.push('## 下一步');
  lines.push(view.next.nextAction);
  lines.push(`## 最近交接`);
  for (const handoff of view.handoffs) lines.push(`- ${handoff.id} → ${handoff.recipient}: ${handoff.nextAction}`);
  if (!view.handoffs.length) lines.push('- 暂无');
  lines.push('边界：以上均为调用者自报；预算、Brier 与信念区间是形式计算，不验证证据真实性、独立性或现实效果。');
  return lines.join('\n');
}

export function buildStatusView(state, campaignId = null) {
  const campaigns = Object.values(state.campaigns).sort((a, b) => b.order - a.order);
  const totals = {
    campaigns: campaigns.length,
    activeCampaigns: campaigns.filter((c) => c.status === 'active').length,
    hypotheses: Object.keys(state.hypotheses).length,
    probes: Object.keys(state.probes).length,
    contests: Object.keys(state.contests).length,
    openContests: Object.values(state.contests).filter((c) => c.status === 'open').length,
    decisions: Object.keys(state.decisions).length,
    instruments: Object.keys(state.instruments).length,
    forecasts: Object.keys(state.forecasts).length,
    resolvedForecasts: Object.values(state.forecasts).filter((f) => f.status === 'resolved').length,
    cycles: Object.keys(state.cycles).length,
    handoffs: Object.keys(state.handoffs).length,
  };
  const calibration = calibrationFromState(state, null);
  const rows = campaigns.map((campaign) => ({
    id: campaign.id,
    title: campaign.title,
    status: campaign.status,
    mode: buildNextView(state, campaign.id)?.mode || null,
    cycles: campaign.cycles,
    rounds: campaign.budget.rounds,
    staleStreak: campaign.staleStreak,
    staleRounds: campaign.budget.staleRounds,
    openObjections: openContests(state, campaign.id).length,
    hypotheses: campaignHypotheses(state, campaign.id).length,
    order: campaign.order,
  }));
  let selected = null;
  if (campaignId) selected = buildBriefView(state, campaignId);
  return { totals, campaigns: rows, calibration, ...(campaignId ? { selectedCampaignId: campaignId, selected } : {}) };
}

export function renderStatus(view) {
  const lines = [];
  lines.push('未央·工作区台账总览');
  lines.push(`战役=${view.totals.campaigns}（active ${view.totals.activeCampaigns}），假设=${view.totals.hypotheses}，探针=${view.totals.probes}，异议=${view.totals.contests}（open ${view.totals.openContests}），决定=${view.totals.decisions}，工具=${view.totals.instruments}，预测=${view.totals.forecasts}（resolved ${view.totals.resolvedForecasts}），轮次=${view.totals.cycles}，交接=${view.totals.handoffs}`);
  for (const row of view.campaigns) {
    lines.push(`- ${row.id} [${row.status}/${row.mode}] ${row.title}｜轮次 ${row.cycles}/${row.rounds}｜停滞 ${row.staleStreak}/${row.staleRounds}｜假设 ${row.hypotheses}｜open 异议 ${row.openObjections}`);
  }
  if (!view.campaigns.length) lines.push('- 暂无战役');
  const cal = view.calibration;
  lines.push(cal.n ? `校准：${cal.n} 条已结算；Brier=${cal.brier}，基线=${cal.baseRateBrier}，skill=${cal.skillScore}。` : `校准：${cal.note}`);
  if (view.selected) {
    lines.push('');
    lines.push(renderBrief(view.selected));
  }
  if (!view.selected && view.selectedCampaignId) lines.push(`未找到 campaign ${view.selectedCampaignId}。`);
  return lines.join('\n');
}

export function buildMapView() {
  return {
    name: '未央 / Weiyang',
    version: VERSION,
    loop: LOOP,
    premise: '工作区级、跨会话的探究台账 + 确定性下一步控制器 + 区间贝叶斯更新 + 预测校准 + 自造仪器登记。',
    operations: {
      'campaign.open': '立战役：title, question, stakes, nonGoals[], baseline, successCriteria[], falsifiers[], owner, tags[]?；budget{rounds,costUnits,staleRounds}；hypotheses[2–6]{claim,role(primary|rival|null|subsidiary),prior{lo,hi},falsifier}。至少一个 primary 与一个 rival/null；claims 不得重复。',
      'campaign.update': 'campaignId, action(pause|resume|close|reopen|amendBudget), note；amendBudget 还要 budget{rounds,costUnits,staleRounds}，只可增加轮次/成本并保留 budgetHistory。',
      'hypothesis.add': 'campaignId + {claim,role,prior,falsifier}；不能与已有假设同文。',
      'hypothesis.update': 'hypothesisId, status(open|weakened|dormant|retired), reason；只改状态，不改先验或观测。',
      'probe.plan': 'campaignId, hypothesisId, question, predictions{ifTrue,ifFalse}, costUnits(1–100), stopIf, rivalId?, instrumentId?。轮次耗尽或累计计划+已完成成本超过预算会拒绝新探针；instrument 必须是全局或同 campaign 专属。',
      'probe.drop': 'probeId, reason；仅 planned→dropped，释放承诺成本。',
      'probe.result': 'probeId, observation, source, access(direct|surrogate|reported|model|other), quality(strong|moderate|weak), likelihood{ifTrue{lo,hi},ifFalse{lo,hi}}, notes?。更新目标假设的信念区间和方向；不自动宣告真假。',
      'contest': 'campaignId, targetType(campaign|hypothesis|probe|instrument|decision), targetId, strongestObjection, basis, status(open|addressed|conceded), reviewer(self|fresh|other), response?, reviewNote?。status≠open 须 response；reviewer≠self 须 reviewNote。',
      'decision': 'campaignId, question, options[2–6]{label,action,costUnits,risk,reversible,statusQuo}, chosen, rationale, assumptions[], tripwires[1–5]{signal,response,owner}, stopLine, reviewTrigger, owner, objectionDisposition[{contestId,disposition(accepted|rejected|overridden),note}], compensation?。必须恰有一个 statusQuo；所有 open 异议必须逐条处置并在同一写入中标为 addressed；不可逆选择须 compensation。',
      'forge': 'campaignId?, name, purpose, interface, use, costUnits(0–1000), latency, status(idea|prototype|verified|retired), verification, limits[1–6], owner, artifact?。注册自造工具/仪器，名字全局唯一。',
      'forecast': 'campaignId?, linkedHypothesisId?, question, probability(0–1), resolutionCriteria, resolveBy, owner。先登记、后结算。',
      'forecast.resolve': 'forecastId, outcome(bool), evidence, resolvedBy。结算后计算 Brier/基线。',
      'cycle': 'campaignId, learned, newSubstantive(bool), blockers[]?, nextStep。自报一轮；newSubstantive=false 会增加停滞计数。',
      'handoff': 'campaignId, recipient, nextAction, notes?, artifacts[]?。自动保存自包含快照：campaign 摘要、全部假设/探针/异议、最新决定与绊线、相关仪器、未决预测对象、开放异议/假设/探针、预算与校准。',
    },
    readOnly: {
      map: '本说明。',
      status: '全工作区台账总览；campaignId 可选；不创建目录。',
      next: '给 campaignId（缺省选最近 active/paused/closed 战役）确定 mode、预算状态、已计划探针、未决异议和下一步。',
      brief: 'campaignId；生成交接级简报。',
    },
    gates: [
      '记录均自报；PASS/verified/outcome 不独立验证。',
      'next 的 mode 是确定性工作流建议，不是真理裁决；已计划探针按登记顺序，不按成本或速度自动评分。',
      'belief 后验仅在输入似然区间内条件有效；区间保留不确定性，不把点估计冒充精度。',
      'Brier/校准只在已结算的自报预测上计算，样本小不是能力认证。',
      '预算/停滞线触发是提醒与交接理由，不自动终止；追加预算只能用 campaign.update{action:"amendBudget"} 明示并留痕，不能静默续预算。',
    ],
  };
}

export function renderMap(view) {
  const lines = [];
  lines.push(`${view.name} ${view.version} — ${view.loop.join(' → ')}`);
  lines.push(view.premise);
  lines.push('');
  lines.push('写 op（args 字段；先用 map）：');
  for (const [op, text] of Object.entries(view.operations)) lines.push(`- ${op}: ${text}`);
  lines.push('');
  lines.push('读 op：');
  for (const [op, text] of Object.entries(view.readOnly)) lines.push(`- ${op}: ${text}`);
  lines.push('');
  lines.push('边界：');
  for (const gateText of view.gates) lines.push(`- ${gateText}`);
  lines.push('');
  lines.push('存储：当前工作区 .dsh/weiyang/ledger.json；同工作区的会话共享，跨工作区隔离。写调用可在 args 中带 requestId 幂等重放；requestId 在同一 op 内唯一（键为 op:requestId），不同 op 可复用。');
  return lines.join('\n');
}

function appendBeliefUpdate(hyp, update) {
  hyp.belief = update.posterior;
  hyp.beliefHistory = Array.isArray(hyp.beliefHistory) ? hyp.beliefHistory : [];
  hyp.beliefHistory.push(update);
}

function getTarget(state, campaignId, targetType, targetId) {
  if (targetType === 'campaign') return targetId === campaignId ? campaignOf(state, campaignId) : null;
  if (targetType === 'hypothesis') {
    const item = ownValue(state.hypotheses, targetId);
    return item?.campaignId === campaignId ? item : null;
  }
  if (targetType === 'probe') {
    const item = ownValue(state.probes, targetId);
    return item?.campaignId === campaignId ? item : null;
  }
  if (targetType === 'instrument') {
    const item = ownValue(state.instruments, targetId);
    return item && (!item.campaignId || item.campaignId === campaignId) ? item : null;
  }
  if (targetType === 'decision') {
    const item = ownValue(state.decisions, targetId);
    return item?.campaignId === campaignId ? item : null;
  }
  return null;
}

function applyCampaignOpen(state, args, meta) {
  for (const list of ['nonGoals', 'successCriteria', 'falsifiers', 'tags']) {
    if (list === 'tags' && args.tags === undefined) continue;
    const problem = ensureUnique(args[list], list, { allowEmpty: list === 'tags' });
    if (problem) return problem;
  }
  if (!args.hypotheses.some((hyp) => hyp.role === 'primary')) return shape('hypotheses 至少需要一个 primary。');
  if (!args.hypotheses.some((hyp) => hyp.role === 'rival' || hyp.role === 'null')) return shape('hypotheses 至少需要一个 rival 或 null（现状基线）。');
  if (args.budget.staleRounds > args.budget.rounds) return shape('budget.staleRounds 不能大于 budget.rounds。');
  const claims = new Set();
  for (const hyp of args.hypotheses) {
    const rangeProblem = validRange(hyp.prior, `hypotheses[${claims.size}].prior`);
    if (rangeProblem) return rangeProblem;
    const key = cleanKey(hyp.claim);
    if (claims.has(key)) return shape('hypotheses 的 claim 不得重复。');
    claims.add(key);
  }
  const order = nextOrder(state);
  const campaignId = newId('camp-');
  const campaign = {
    id: campaignId,
    title: args.title,
    question: args.question,
    stakes: args.stakes,
    nonGoals: args.nonGoals,
    baseline: args.baseline,
    successCriteria: args.successCriteria,
    falsifiers: args.falsifiers,
    budget: args.budget,
    owner: args.owner,
    tags: args.tags || [],
    status: 'active',
    cycles: 0,
    staleStreak: 0,
    statusHistory: [],
    order,
    ...stamp(meta.sessionId, meta.now),
  };
  state.campaigns[campaignId] = campaign;
  const createdHypotheses = [];
  for (const input of args.hypotheses) {
    const hypId = newId('hyp-');
    const hyp = {
      id: hypId,
      campaignId,
      claim: input.claim,
      role: input.role,
      prior: input.prior,
      belief: input.prior,
      beliefHistory: [],
      falsifier: input.falsifier,
      status: 'open',
      order: nextOrder(state),
      ...stamp(meta.sessionId, meta.now),
    };
    state.hypotheses[hypId] = hyp;
    createdHypotheses.push(hyp);
  }
  return { ok: true, id: campaignId, record: campaign, extra: { hypotheses: createdHypotheses } };
}

function applyCampaignUpdate(state, args, meta) {
  const { campaign, error } = requireCampaign(state, args.campaignId);
  if (error) return error;
  if (args.action === 'amendBudget') {
    if (!['active', 'paused'].includes(campaign.status)) return gate('只有 active/paused 战役可以修改预算；已关闭的战役先 reopen。');
    if (!args.budget) return shape('amendBudget 必须给出 budget{rounds,costUnits,staleRounds}。');
    if (args.budget.rounds < campaign.budget.rounds) return shape('轮次预算只能增加，不能通过下调预算规避原承诺。');
    if (args.budget.costUnits < campaign.budget.costUnits) return shape('成本预算只能增加，不能通过下调预算规避原承诺。');
    if (args.budget.staleRounds > args.budget.rounds) return shape('budget.staleRounds 不能大于 budget.rounds。');
    const committed = probeCost(state, campaign.id, ['planned', 'done']);
    if (args.budget.costUnits < committed) return shape(`新成本预算 ${args.budget.costUnits} 低于已承诺成本 ${committed}。`);
    const from = { ...campaign.budget };
    const to = { ...args.budget };
    campaign.budgetHistory = campaign.budgetHistory || [];
    campaign.budgetHistory.push({
      from, to, note: args.note, order: nextOrder(state),
      at: new Date(meta.now).toISOString(), bySession: meta.sessionId || null,
    });
    campaign.budget = to;
    return { ok: true, id: campaign.id, record: campaign, extra: { budgetChange: { from, to, note: args.note } } };
  }
  if (args.budget !== undefined) return shape('budget 只能用于 amendBudget；状态迁移请去掉 budget。');
  const allowed = {
    pause: ['active'],
    resume: ['paused'],
    close: ['active', 'paused'],
    reopen: ['closed'],
  };
  const to = { pause: 'paused', resume: 'active', close: 'closed', reopen: 'active' }[args.action];
  if (!allowed[args.action].includes(campaign.status)) return fail('WEIYANG_INVALID_TRANSITION', `campaign 状态 ${campaign.status} 不能执行 ${args.action}。`);
  const from = campaign.status;
  campaign.status = to;
  campaign.statusReason = args.note;
  campaign.statusHistory = campaign.statusHistory || [];
  campaign.statusHistory.push({ from, to, note: args.note, order: nextOrder(state), at: new Date(meta.now).toISOString(), bySession: meta.sessionId || null });
  return { ok: true, id: campaign.id, record: campaign };
}

function applyHypothesisAdd(state, args, meta) {
  const { campaign, error } = requireCampaign(state, args.campaignId);
  if (error) return error;
  if (campaign.status === 'closed') return gate('已关闭的战役不能新增假设；先 reopen。');
  const rangeProblem = validRange(args.prior, 'prior');
  if (rangeProblem) return rangeProblem;
  const existing = campaignHypotheses(state, args.campaignId);
  if (existing.some((hyp) => cleanKey(hyp.claim) === cleanKey(args.claim))) return shape('该 campaign 已有同文假设。');
  const hypId = newId('hyp-');
  const hyp = {
    id: hypId, campaignId: args.campaignId, claim: args.claim, role: args.role,
    prior: args.prior, belief: args.prior, beliefHistory: [], falsifier: args.falsifier,
    status: 'open', order: nextOrder(state), ...stamp(meta.sessionId, meta.now),
  };
  state.hypotheses[hypId] = hyp;
  return { ok: true, id: hypId, record: hyp };
}

function applyHypothesisUpdate(state, args, meta) {
  const hyp = ownValue(state.hypotheses, args.hypothesisId);
  if (!hyp) return notFound(`找不到 hypothesis ${args.hypothesisId}。`);
  const from = hyp.status;
  hyp.status = args.status;
  hyp.statusReason = args.reason;
  hyp.statusHistory = hyp.statusHistory || [];
  hyp.statusHistory.push({ from, to: args.status, reason: args.reason, order: nextOrder(state), at: new Date(meta.now).toISOString(), bySession: meta.sessionId || null });
  return { ok: true, id: hyp.id, record: hyp };
}

function applyProbePlan(state, args, meta) {
  const { campaign, error } = requireCampaign(state, args.campaignId);
  if (error) return error;
  if (campaign.status !== 'active') return gate(`campaign 状态为 ${campaign.status}，只有 active 才能计划探针。`);
  if (campaign.cycles >= campaign.budget.rounds) {
    return budgetExceeded(`轮次预算已用尽（${campaign.cycles}/${campaign.budget.rounds}）；已计划探针仍可收尾，但新探针需先用 campaign.update{action:"amendBudget"} 明示追加预算。`);
  }
  const hyp = ownValue(state.hypotheses, args.hypothesisId);
  if (!hyp || hyp.campaignId !== args.campaignId) return notFound(`找不到属于该 campaign 的 hypothesis ${args.hypothesisId}。`);
  if (hyp.status !== 'open') return gate(`假设 ${hyp.id} 状态为 ${hyp.status}，不再作为探针目标；可用 hypothesis.update 重开。`);
  if (args.rivalId) {
    const rival = ownValue(state.hypotheses, args.rivalId);
    if (!rival || rival.campaignId !== args.campaignId) return notFound(`找不到 rival ${args.rivalId}。`);
    if (rival.id === hyp.id) return shape('rivalId 不能等于 hypothesisId。');
  }
  if (args.instrumentId) {
    const instrument = ownValue(state.instruments, args.instrumentId);
    if (!instrument) return notFound(`找不到 instrument ${args.instrumentId}。`);
    if (instrument.campaignId && instrument.campaignId !== args.campaignId) {
      return shape(`instrument ${args.instrumentId} 是 campaign ${instrument.campaignId} 的专属工具，不能跨 campaign 引用；请用全局登记或在该 campaign 重新 forge。`);
    }
  }
  const committed = probeCost(state, args.campaignId, ['planned', 'done']);
  if (committed + args.costUnits > campaign.budget.costUnits) {
    return budgetExceeded(`计划后成本 ${committed + args.costUnits} 超过预算 ${campaign.budget.costUnits}；先 probe.drop 或交接/改预算理由。`);
  }
  const probeId = newId('probe-');
  const probe = {
    id: probeId, campaignId: args.campaignId, hypothesisId: args.hypothesisId, rivalId: args.rivalId || null,
    question: args.question, predictions: args.predictions,
    costUnits: args.costUnits, stopIf: args.stopIf,
    instrumentId: args.instrumentId || null, status: 'planned', order: nextOrder(state),
    ...stamp(meta.sessionId, meta.now),
  };
  state.probes[probeId] = probe;
  return { ok: true, id: probeId, record: probe };
}

function applyProbeDrop(state, args, meta) {
  const probe = ownValue(state.probes, args.probeId);
  if (!probe) return notFound(`找不到 probe ${args.probeId}。`);
  if (probe.status !== 'planned') return gate(`只有 planned 探针可 drop；当前 ${probe.status}。`);
  probe.status = 'dropped';
  probe.dropReason = args.reason;
  probe.droppedAt = new Date(meta.now).toISOString();
  return { ok: true, id: probe.id, record: probe };
}

function applyProbeResult(state, args, meta) {
  const probe = ownValue(state.probes, args.probeId);
  if (!probe) return notFound(`找不到 probe ${args.probeId}。`);
  if (probe.status !== 'planned') return gate(`探针状态为 ${probe.status}，不能再记结果。`);
  const hyp = ownValue(state.hypotheses, probe.hypothesisId);
  if (!hyp) return notFound(`找不到目标 hypothesis ${probe.hypothesisId}。`);
  const likelihoodProblem = validLikelihood(args.likelihood);
  if (likelihoodProblem) return likelihoodProblem;
  const priorBefore = hyp.belief;
  const update = bayesRange(priorBefore, args.likelihood);
  const order = nextOrder(state);
  probe.status = 'done';
  probe.observation = args.observation;
  probe.source = args.source;
  probe.access = args.access;
  probe.quality = args.quality;
  probe.likelihood = args.likelihood;
  probe.notes = args.notes || null;
  probe.priorBefore = priorBefore;
  probe.posteriorAfter = { lo: update.lo, hi: update.hi };
  probe.direction = update.direction;
  probe.resultOrder = order;
  probe.completedAt = new Date(meta.now).toISOString();
  if (update.warning) probe.beliefWarning = update.warning;
  appendBeliefUpdate(hyp, {
    probeId: probe.id, prior: priorBefore, likelihood: args.likelihood,
    posterior: { lo: update.lo, hi: update.hi }, direction: update.direction,
    order, at: new Date(meta.now).toISOString(), bySession: meta.sessionId || null,
    ...(update.degenerate ? { degenerate: true, warning: update.warning } : {}),
  });
  return { ok: true, id: probe.id, record: probe, extra: { update: { prior: priorBefore, posterior: probe.posteriorAfter, direction: update.direction } } };
}

function applyContest(state, args, meta) {
  const { campaign, error } = requireCampaign(state, args.campaignId);
  if (error) return error;
  const target = getTarget(state, args.campaignId, args.targetType, args.targetId);
  if (!target) return notFound(`找不到 ${args.targetType}:${args.targetId}（必须属于该 campaign，instrument 可为全局）。`);
  if (args.status !== 'open' && !hasContent(args.response)) return shape('status 不是 open 时必须写 response。');
  if (args.reviewer !== 'self' && !hasContent(args.reviewNote)) return shape('reviewer 为 fresh/other 时必须写 reviewNote（仍只是自报标签）。');
  const contestId = newId('obj-');
  const contest = {
    id: contestId, campaignId: args.campaignId, targetType: args.targetType, targetId: args.targetId,
    strongestObjection: args.strongestObjection, basis: args.basis,
    response: args.response || null, status: args.status, reviewer: args.reviewer,
    reviewNote: args.reviewNote || null, order: nextOrder(state), ...stamp(meta.sessionId, meta.now),
  };
  state.contests[contestId] = contest;
  return { ok: true, id: contestId, record: contest };
}

function applyDecision(state, args, meta) {
  const { campaign, error } = requireCampaign(state, args.campaignId);
  if (error) return error;
  if (campaign.status !== 'active') return gate(`campaign 状态为 ${campaign.status}，只有 active 才能记录决定。`);
  const labels = new Set();
  let statusQuoCount = 0;
  for (const option of args.options) {
    const key = cleanKey(option.label);
    if (labels.has(key)) return shape('options.label 不得重复。');
    labels.add(key);
    if (option.statusQuo) statusQuoCount += 1;
  }
  if (statusQuoCount !== 1) return shape('options 必须恰有一个 statusQuo=true（现状/不作为基线）。');
  const chosen = args.options.find((option) => cleanKey(option.label) === cleanKey(args.chosen));
  if (!chosen) return shape('chosen 必须匹配某个 option.label。');
  if (!chosen.reversible && !hasContent(args.compensation)) return gate('不可逆选择必须写 compensation（补偿/回滚/承担方式）。');
  const open = openContests(state, args.campaignId);
  const dispositions = args.objectionDisposition || [];
  const seen = new Set();
  for (const item of dispositions) {
    if (seen.has(item.contestId)) return shape('objectionDisposition 不得重复同一 contestId。');
    seen.add(item.contestId);
    const contest = ownValue(state.contests, item.contestId);
    if (!contest || contest.campaignId !== args.campaignId) return notFound(`找不到属于该 campaign 的 contest ${item.contestId}。`);
    if (contest.status !== 'open') return shape(`contest ${item.contestId} 不是 open；无需再 disposition。`);
  }
  const missing = open.filter((contest) => !seen.has(contest.id));
  if (missing.length) return gate(`仍有未决异议未处置：${missing.map((item) => item.id).join(', ')}。先逐条写 objectionDisposition。`);
  if (open.length === 0 && dispositions.length > 0) return shape('没有 open 异议时不应写 objectionDisposition。');
  const decisionId = newId('dec-');
  const order = nextOrder(state);
  const decidedAt = new Date(meta.now).toISOString();
  // A disposition is not just prose inside the decision: it closes the open
  // obstruction in the same atomic write. Otherwise the very next `next` call
  // would still report the same objection as unresolved forever.
  for (const item of dispositions) {
    const contest = ownValue(state.contests, item.contestId);
    contest.status = 'addressed';
    contest.resolvedByDecisionId = decisionId;
    contest.dispositionHistory = contest.dispositionHistory || [];
    contest.dispositionHistory.push({
      decisionId, disposition: item.disposition, note: item.note, at: decidedAt, bySession: meta.sessionId || null,
    });
  }
  const decision = {
    id: decisionId, campaignId: args.campaignId, question: args.question, options: args.options,
    chosen: chosen.label, chosenOption: chosen, rationale: args.rationale, assumptions: args.assumptions,
    tripwires: args.tripwires, stopLine: args.stopLine, reviewTrigger: args.reviewTrigger,
    owner: args.owner, objectionDisposition: dispositions, compensation: args.compensation || null,
    order, ...stamp(meta.sessionId, meta.now),
  };
  state.decisions[decisionId] = decision;
  return { ok: true, id: decisionId, record: decision };
}

function applyForge(state, args, meta) {
  if (args.campaignId) {
    const { error } = requireCampaign(state, args.campaignId);
    if (error) return error;
  }
  const problem = ensureUnique(args.limits, 'limits');
  if (problem) return problem;
  if (Object.values(state.instruments).some((item) => cleanKey(item.name) === cleanKey(args.name))) return shape('instrument name 已存在（全局唯一）。');
  const order = nextOrder(state);
  const instrumentId = newId('inst-');
  const instrument = {
    id: instrumentId, campaignId: args.campaignId || null, name: args.name, purpose: args.purpose,
    interface: args.interface, use: args.use, costUnits: args.costUnits, latency: args.latency,
    status: args.status, verification: args.verification, limits: args.limits, owner: args.owner,
    artifact: args.artifact || null, order, ...stamp(meta.sessionId, meta.now),
  };
  state.instruments[instrumentId] = instrument;
  return { ok: true, id: instrumentId, record: instrument };
}

function applyForecast(state, args, meta) {
  let campaignId = args.campaignId || null;
  if (campaignId) {
    const { error } = requireCampaign(state, campaignId);
    if (error) return error;
  }
  if (args.linkedHypothesisId) {
    const hyp = ownValue(state.hypotheses, args.linkedHypothesisId);
    if (!hyp) return notFound(`找不到 linkedHypothesisId ${args.linkedHypothesisId}。`);
    if (campaignId && hyp.campaignId !== campaignId) return shape('linkedHypothesisId 不在该 campaign。');
    if (!campaignId) campaignId = hyp.campaignId;
  }
  const forecastId = newId('fc-');
  const forecast = {
    id: forecastId, campaignId, linkedHypothesisId: args.linkedHypothesisId || null,
    question: args.question, probability: args.probability, resolutionCriteria: args.resolutionCriteria,
    resolveBy: args.resolveBy, owner: args.owner, status: 'open', outcome: null, evidence: null,
    resolvedBy: null, brier: null, order: nextOrder(state), ...stamp(meta.sessionId, meta.now),
  };
  state.forecasts[forecastId] = forecast;
  return { ok: true, id: forecastId, record: forecast };
}

function applyForecastResolve(state, args, meta) {
  const forecast = ownValue(state.forecasts, args.forecastId);
  if (!forecast) return notFound(`找不到 forecast ${args.forecastId}。`);
  if (forecast.status !== 'open') return gate(`预测状态为 ${forecast.status}，不能重复结算。`);
  forecast.status = 'resolved';
  forecast.outcome = args.outcome;
  forecast.evidence = args.evidence;
  forecast.resolvedBy = args.resolvedBy;
  forecast.brier = round6((forecast.probability - (args.outcome ? 1 : 0)) ** 2);
  forecast.resolvedAt = new Date(meta.now).toISOString();
  forecast.resolveOrder = nextOrder(state);
  forecast.resolveSession = meta.sessionId || null;
  return { ok: true, id: forecast.id, record: forecast };
}

function applyCycle(state, args, meta) {
  const { campaign, error } = requireCampaign(state, args.campaignId);
  if (error) return error;
  if (campaign.status === 'closed') return gate('已关闭的战役不能新增轮次；先 reopen。');
  const problems = ensureUnique(args.blockers || [], 'blockers', { allowEmpty: true });
  if (problems) return problems;
  campaign.cycles += 1;
  campaign.staleStreak = args.newSubstantive ? 0 : campaign.staleStreak + 1;
  const cycleId = newId('cycle-');
  const cycle = {
    id: cycleId, campaignId: args.campaignId, learned: args.learned, newSubstantive: args.newSubstantive,
    blockers: args.blockers || [], nextStep: args.nextStep, order: nextOrder(state), ...stamp(meta.sessionId, meta.now),
  };
  state.cycles[cycleId] = cycle;
  return { ok: true, id: cycleId, record: cycle };
}

function applyHandoff(state, args, meta) {
  const { campaign, error } = requireCampaign(state, args.campaignId);
  if (error) return error;
  if (args.artifacts !== undefined) {
    const problem = ensureUnique(args.artifacts, 'artifacts', { allowEmpty: true });
    if (problem) return problem;
  }
  const handoffId = newId('handoff-');
  const next = buildNextView(state, args.campaignId);
  const latestDecision = Object.values(state.decisions)
    .filter((decision) => decision.campaignId === args.campaignId)
    .sort((a, b) => b.order - a.order)[0] || null;
  const openForecastItems = Object.values(state.forecasts)
    .filter((fc) => fc.campaignId === args.campaignId && fc.status === 'open')
    .sort((a, b) => a.order - b.order);
  const instruments = Object.values(state.instruments)
    .filter((item) => !item.campaignId || item.campaignId === args.campaignId)
    .sort((a, b) => b.order - a.order);
  const openItems = {
    mode: next.mode,
    campaign: {
      id: campaign.id, title: campaign.title, question: campaign.question, stakes: campaign.stakes,
      baseline: campaign.baseline, nonGoals: campaign.nonGoals, successCriteria: campaign.successCriteria,
      falsifiers: campaign.falsifiers, owner: campaign.owner, status: campaign.status,
    },
    hypotheses: campaignHypotheses(state, args.campaignId).sort((a, b) => a.order - b.order),
    probes: Object.values(state.probes).filter((probe) => probe.campaignId === args.campaignId).sort((a, b) => a.order - b.order),
    contests: Object.values(state.contests).filter((item) => item.campaignId === args.campaignId).sort((a, b) => a.order - b.order),
    latestDecision: latestDecision ? {
      id: latestDecision.id, question: latestDecision.question, chosen: latestDecision.chosen,
      chosenOption: latestDecision.chosenOption, rationale: latestDecision.rationale, assumptions: latestDecision.assumptions,
      tripwires: latestDecision.tripwires, stopLine: latestDecision.stopLine, reviewTrigger: latestDecision.reviewTrigger,
      owner: latestDecision.owner, objectionDisposition: latestDecision.objectionDisposition, order: latestDecision.order,
    } : null,
    instruments,
    openObjections: next.openObjections,
    plannedProbes: next.plannedProbes,
    openHypotheses: next.openHypotheses,
    budget: next.budget,
    calibration: next.calibration,
    openForecasts: openForecastItems,
    openForecastCount: openForecastItems.length,
  };
  const handoff = {
    id: handoffId, campaignId: args.campaignId, recipient: args.recipient, nextAction: args.nextAction,
    notes: args.notes || null, artifacts: args.artifacts || [], openItems, order: nextOrder(state),
    ...stamp(meta.sessionId, meta.now),
  };
  state.handoffs[handoffId] = handoff;
  return { ok: true, id: handoffId, record: handoff };
}

export function applyOp(state, op, args, meta = {}) {
  const problem = ensureMeaningfulStrings(args);
  if (problem) return problem;
  const draft = structuredClone(state);
  const context = { sessionId: meta.sessionId || null, now: meta.now || Date.now() };
  let result;
  try {
    switch (op) {
      case 'campaign.open': result = applyCampaignOpen(draft, args, context); break;
      case 'campaign.update': result = applyCampaignUpdate(draft, args, context); break;
      case 'hypothesis.add': result = applyHypothesisAdd(draft, args, context); break;
      case 'hypothesis.update': result = applyHypothesisUpdate(draft, args, context); break;
      case 'probe.plan': result = applyProbePlan(draft, args, context); break;
      case 'probe.drop': result = applyProbeDrop(draft, args, context); break;
      case 'probe.result': result = applyProbeResult(draft, args, context); break;
      case 'contest': result = applyContest(draft, args, context); break;
      case 'decision': result = applyDecision(draft, args, context); break;
      case 'forge': result = applyForge(draft, args, context); break;
      case 'forecast': result = applyForecast(draft, args, context); break;
      case 'forecast.resolve': result = applyForecastResolve(draft, args, context); break;
      case 'cycle': result = applyCycle(draft, args, context); break;
      case 'handoff': result = applyHandoff(draft, args, context); break;
      default:
        return fail('WEIYANG_INVALID_INPUT', `op ${op} 不是写操作。`);
    }
  } catch (error) {
    return fail('WEIYANG_INTERNAL_ERROR', String(error?.message || error));
  }
  if (!result.ok) return result;
    const nextCampaignId = result.record?.campaignId || (op.startsWith('campaign.') ? result.id : null);
  const next = nextCampaignId ? buildNextView(draft, nextCampaignId) : buildNextView(draft, null);
  return { ...result, ...(result.extra || {}), state: draft, next };
}
