// Deterministic method selector and compact language generator. It is a
// retrieval-and-scaffolding tool: it does not execute research or adjudicate
// historical truth; it selects lenses and turns them into short, actionable
// language and links to existing Weiyang tools.
import { validateSchema } from '../validate.js';
import {
  AUDIT_FIELDS,
  METHODS,
  METHOD_FAMILIES,
  METHOD_STAGES,
  getMethod,
} from './catalog.js';
import { METHOD_HABITS_TEXT } from './habits.js';
import { METHOD_INPUT_SCHEMA } from './schema.js';

export const METHOD_VERSION = 1;
export const METHOD_TOOL = 'weiyang_method';

const DEFAULT_LIMIT = 4;

const DEFAULT_BY_STAGE = Object.freeze({
  frame: ['socratic-elenchus', 'confucian-rectification', 'kant-hegel', 'bacon-descartes'],
  probe: ['peirce-popper-kuhn', 'mohist-three-tests', 'nyaya-inference', 'lakatos-programmes'],
  design: ['simon-bounded-design', 'systems-cybernetics', 'triz-axiomatic', 'daoist-wuwei', 'engineering-philosophy'],
  audit: ['socratic-elenchus', 'bacon-descartes', 'peirce-popper-kuhn', 'engineering-philosophy'],
  incident: ['safety-learning', 'engineering-philosophy', 'peirce-popper-kuhn'],
  decide: ['simon-bounded-design', 'lakatos-programmes', 'daoist-wuwei', 'engineering-philosophy'],
  handoff: ['confucian-rectification', 'lakatos-programmes', 'daoist-wuwei'],
  learn: ['safety-learning', 'peirce-popper-kuhn', 'skeptical-suspension'],
  default: ['socratic-elenchus', 'bacon-descartes', 'peirce-popper-kuhn', 'simon-bounded-design', 'engineering-philosophy'],
});

const DEFAULT_AUDIT_METHODS = Object.freeze(['socratic-elenchus', 'bacon-descartes', 'peirce-popper-kuhn']);
const AUDIT_FIELD_BY_KEY = new Map(AUDIT_FIELDS.map((field) => [field.key, field]));

class MethodError extends Error {
  constructor(code, message, errors = []) {
    super(message);
    this.name = 'MethodError';
    this.code = code;
    this.errors = errors;
  }
}

function fail(code, message, errors = []) {
  return {
    ok: false,
    error: code,
    text: `weiyang_method 未执行：${message}`,
    ...(errors.length ? { errors } : {}),
  };
}

function normalizeText(value) {
  return String(value || '').normalize('NFKC').toLowerCase();
}

function hasKeyword(haystack, keyword) {
  const needle = normalizeText(keyword);
  if (!needle) return false;
  if (/^[a-z0-9_-]+$/.test(needle)) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(haystack);
  }
  return haystack.includes(needle);
}

function scoreCard(card, haystack, stage) {
  const hits = [];
  let score = 0;
  for (const keyword of card.keywords) {
    if (hasKeyword(haystack, keyword)) {
      hits.push(keyword);
      score += 1;
    }
  }
  const stageMatch = Boolean(stage && card.stages.includes(stage));
  if (stageMatch) score += 5;
  return { score, hits, stageMatch };
}

function resolveRequested(input) {
  if (!Array.isArray(input.methods) || input.methods.length === 0) return null;
  const cards = [];
  const unknown = [];
  for (const raw of input.methods) {
    const card = getMethod(raw);
    if (!card) unknown.push(String(raw));
    else if (!cards.some((item) => item.id === card.id)) cards.push(card);
  }
  if (unknown.length) throw new MethodError('WEIYANG_METHOD_UNKNOWN_ID', `未知方法 ID：${unknown.join(', ')}`, unknown);
  return cards;
}

function selectEntries(input) {
  const requested = resolveRequested(input);
  const requestedLimit = Number.isInteger(input.limit) ? input.limit : DEFAULT_LIMIT;
  if (requested) {
    return {
      source: 'requested',
      entries: requested.slice(0, 8).map((card) => ({ card, score: 0, why: 'requested' })),
    };
  }
  const haystack = normalizeText([input.situation, input.goal].filter(Boolean).join('\n'));
  const scored = METHODS.map((card, index) => ({
    card,
    index,
    ...scoreCard(card, haystack, input.stage),
  }));
  const matched = scored
    .filter((entry) => entry.hits.length > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index);
  const prioritized = input.stage ? matched.filter((entry) => entry.stageMatch) : matched;
  const deferred = input.stage ? matched.filter((entry) => !entry.stageMatch) : [];
  const entries = prioritized.slice(0, requestedLimit).map((entry) => ({
    card: entry.card,
    score: entry.score,
    why: [
      ...(entry.stageMatch ? [`stage:${input.stage}`] : []),
      `keywords:${entry.hits.slice(0, 4).join('/')}`,
    ].join('; '),
  }));
  if (entries.length < requestedLimit) {
    const ids = DEFAULT_BY_STAGE[input.stage] || DEFAULT_BY_STAGE.default;
    for (const id of ids) {
      if (entries.length >= requestedLimit) break;
      if (entries.some((entry) => entry.card.id === id)) continue;
      const card = getMethod(id);
      if (card) entries.push({ card, score: 0, why: input.stage ? `stage:${input.stage} (default)` : 'default' });
    }
  }
  if (entries.length < requestedLimit) {
    for (const entry of scored.filter((item) => item.stageMatch)) {
      if (entries.length >= requestedLimit) break;
      if (entries.some((item) => item.card.id === entry.card.id)) continue;
      entries.push({ card: entry.card, score: entry.score, why: `stage:${input.stage} (stage-only)` });
    }
  }
  if (entries.length < requestedLimit) {
    for (const entry of deferred) {
      if (entries.length >= requestedLimit) break;
      if (entries.some((item) => item.card.id === entry.card.id)) continue;
      entries.push({
        card: entry.card,
        score: entry.score,
        why: `keywords:${entry.hits.slice(0, 4).join('/')} (off-stage)`,
      });
    }
  }
  return { source: matched.length ? 'keywords' : 'fallback', entries };
}

export function selectMethods(input = {}) {
  const { source, entries } = selectEntries(input);
  return {
    situation: input.situation,
    ...(input.goal !== undefined ? { goal: input.goal } : {}),
    ...(input.stage !== undefined ? { stage: input.stage } : {}),
    source,
    selected: entries.map(({ card, score, why }) => ({
      id: card.id,
      label: card.label,
      era: card.era,
      family: card.family,
      operation: card.operation,
      next: card.next,
      score,
      why,
    })),
  };
}

function unique(items) {
  return [...new Set(items)];
}

function clip(value, limit = 120) {
  const compact = String(value || '').replace(/\s+/g, ' ').trim();
  return compact.length > limit ? `${compact.slice(0, limit)}…` : compact;
}

function renderBrief(brief) {
  const lines = [];
  lines.push(`【一句话】${brief.headline}`);
  lines.push('【方法原语】');
  brief.primitives.forEach((primitive, index) => {
    lines.push(`${index + 1}. ${primitive.label}（${primitive.era}）：${primitive.operation}`);
  });
  lines.push('【先问】');
  for (const question of brief.questions) lines.push(`- ${question}`);
  lines.push('【动作】');
  for (const move of brief.moves) lines.push(`- ${move}`);
  lines.push('【守卫】');
  for (const guard of brief.guards) lines.push(`- ${guard}`);
  lines.push(`【下一步】${brief.nextAction}`);
  if (brief.automation.length) lines.push(`【可调用】${brief.automation.join('；')}`);
  lines.push(`【边界】${brief.note}`);
  return lines.join('\n');
}

export function briefMethods(input = {}) {
  const selection = selectMethods(input);
  const cards = selection.selected.map((item) => getMethod(item.id));
  const labels = cards.map((card) => card.label);
  const situation = clip(input.situation, 120);
  const headline = `${labels.slice(0, 3).join(' → ')}：先把「${situation}」变成可判别的问题，再用最小可验证行动推进。`;
  const oneLine = cards.length > 1
    ? `${cards[0].label}先行；${cards[1].label}检查盲点；最后用 ${cards[cards.length - 1].label} 决定是否推进。`
    : labels[0];
  const primitives = cards.map((card) => ({
    id: card.id,
    label: card.label,
    era: card.era,
    operation: card.operation,
    next: card.next,
    guard: card.guard,
    automation: card.automation,
  }));
  const questions = unique(cards.flatMap((card) => card.questions)).slice(0, 7);
  const moves = unique(cards.flatMap((card) => card.moves)).slice(0, 8);
  const guards = unique(cards.map((card) => card.guard)).slice(0, 4);
  const auditChecklist = unique(cards.flatMap((card) => card.auditFields)).map((field) => {
    const meta = AUDIT_FIELD_BY_KEY.get(field);
    return { field, label: meta?.label || field, question: meta?.question || '' };
  });
  const nextActions = unique(cards.map((card) => card.next)).slice(0, 3);
  const automation = unique(cards.flatMap((card) => card.automation)).slice(0, 10);
  const brief = {
    tool: METHOD_TOOL,
    version: METHOD_VERSION,
    situation: input.situation,
    ...(input.goal !== undefined ? { goal: input.goal } : {}),
    ...(input.stage !== undefined ? { stage: input.stage } : {}),
    source: selection.source,
    selection: selection.selected,
    selected: cards.map((card) => card.id),
    headline,
    oneLine,
    primitives,
    questions,
    moves,
    guards,
    auditChecklist,
    automation,
    nextAction: nextActions[0],
    nextActions,
    note: '方法卡是历史方法的设计性转译，不是原典校勘或真理裁决；brief 只提供可操作语言与下一步，不验证事实、来源真实性或效果。',
  };
  brief.text = renderBrief(brief);
  return brief;
}

function filled(value) {
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0 && value.every((item) => typeof item === 'string' && item.trim().length > 0);
  return false;
}

function renderAudit(audit) {
  const lines = [];
  lines.push(`【结构审计】${audit.status}（${audit.presentFields.length}/${audit.requiredFields.length} 项已写）`);
  lines.push(`【主张】${clip(audit.claim, 160)}`);
  lines.push(`【方法】${audit.selection.map((item) => item.label).join('、')}`);
  if (audit.presentFields.length) lines.push(`【已写】${audit.presentFields.join('、')}`);
  if (audit.missingFields.length) lines.push(`【缺失】${audit.missingFields.join('、')}`);
  if (audit.questions.length) {
    lines.push('【先问】');
    for (const question of audit.questions) lines.push(`- ${question}`);
  }
  if (audit.nextActions.length) {
    lines.push('【下一步】');
    for (const action of audit.nextActions) lines.push(`- ${action}`);
  }
  lines.push(`【边界】${audit.note}`);
  return lines.join('\n');
}

export function auditMethod(input = {}) {
  const requested = Array.isArray(input.methods) && input.methods.length > 0
    ? resolveRequested(input)
    : DEFAULT_AUDIT_METHODS.map((id) => getMethod(id));
  const selection = requested.map((card) => ({
    id: card.id,
    label: card.label,
    era: card.era,
    family: card.family,
    operation: card.operation,
    next: card.next,
    score: 0,
    why: 'audit-baseline',
  }));
  const requiredFields = unique(requested.flatMap((card) => card.auditFields));
  const presentFields = requiredFields.filter((field) => filled(input[field]));
  const missingFields = requiredFields.filter((field) => !presentFields.includes(field));
  const checklist = requiredFields.map((field) => {
    const meta = AUDIT_FIELD_BY_KEY.get(field);
    return {
      field,
      label: meta?.label || field,
      present: presentFields.includes(field),
      question: meta?.question || '',
    };
  });
  const questions = unique([
    ...missingFields.map((field) => AUDIT_FIELD_BY_KEY.get(field)?.question).filter(Boolean),
    ...requested.flatMap((card) => card.questions),
  ]).slice(0, 8);
  const nextActions = unique([
    ...(missingFields.length ? [`补写缺失结构字段：${missingFields.join('、')}`] : []),
    ...requested.map((card) => card.next),
  ]).slice(0, 4);
  const audit = {
    tool: METHOD_TOOL,
    version: METHOD_VERSION,
    claim: input.claim,
    selection,
    status: missingFields.length ? 'needs-work' : 'ready',
    ready: missingFields.length === 0,
    requiredFields,
    presentFields,
    missingFields,
    checklist,
    questions,
    nextActions,
    note: '只检查方法卡要求的结构字段是否写出，不判断内容真实性、充分性、证据质量或审阅独立性；结构齐全仍需 weiyang_verify 与实际检验。',
  };
  audit.text = renderAudit(audit);
  return audit;
}

export function methodMapView() {
  return {
    tool: METHOD_TOOL,
    version: METHOD_VERSION,
    purpose: `工程哲学方法台：${METHODS.length} 张历史方法卡 → 情境匹配 → 紧凑可操作语言 → 结构缺口审计。`,
    operations: ['map', 'explain', 'select', 'brief', 'audit'],
    stages: METHOD_STAGES,
    families: METHOD_FAMILIES.map((family) => ({
      ...family,
      methods: METHODS.filter((method) => method.family === family.id).map((method) => method.id),
    })),
    methods: METHODS.map((method) => ({
      id: method.id,
      label: method.label,
      era: method.era,
      family: method.family,
      stages: method.stages,
      operation: method.operation,
      automation: method.automation,
      auditFields: method.auditFields,
    })),
    auditFields: AUDIT_FIELDS,
    habits: METHOD_HABITS_TEXT,
    boundaries: [
      '方法卡是历史思想的设计性转译，不是历史原典校勘或真理裁决。',
      'select/brief 用关键词与阶段做确定性匹配；它不理解语义，可能漏选或误选，可用 methods 显式覆盖。',
      'audit 只检查结构字段是否写出，不验证内容、证据、概率或审阅者独立性。',
    ],
  };
}

function renderMap(view) {
  const lines = [];
  lines.push(`${view.tool} v${view.version} — 工程哲学方法台`);
  lines.push(`操作：${view.operations.join(' / ')}；阶段：${view.stages.map((stage) => stage.id).join(' / ')}`);
  for (const family of view.families) {
    lines.push(`【${family.label}】`);
    for (const method of view.methods.filter((item) => item.family === family.id)) {
      lines.push(`- ${method.id}（${method.label}，${method.era}）：${method.operation}`);
    }
  }
  lines.push(`审计字段：${view.auditFields.map((field) => `${field.key}(${field.label})`).join('；')}`);
  lines.push(`【静态方法习惯】\n${view.habits}`);
  lines.push(`边界：${view.boundaries.join(' ')}`);
  return lines.join('\n');
}

function renderSelection(selection) {
  const lines = [`【方法选择】${selection.source}${selection.stage ? ` · stage=${selection.stage}` : ''}`];
  selection.selected.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.label}（${item.era}，${item.id}）：${item.operation}`);
    if (item.why) lines.push(`   理由：${item.why}`);
  });
  return lines.join('\n');
}

function renderExplain(card) {
  return [
    `【站】${card.era} · ${card.label}`,
    `【来源】${card.source}`,
    `【历史】${card.station}`,
    `【可迁移】${card.value}`,
    `【操作】${card.operation}`,
    '【先问】',
    ...card.questions.map((question) => `- ${question}`),
    '【动作】',
    ...card.moves.map((move) => `- ${move}`),
    `【守卫】${card.guard}`,
    `【下一步】${card.next}`,
    `【自动化】${card.automation.join('；')}`,
    `【关联】${card.related.join('、')}`,
  ].join('\n');
}

export function executeMethod(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const errors = validateSchema(METHOD_INPUT_SCHEMA, input, 'args');
  if (errors.length) return fail('WEIYANG_METHOD_INVALID_INPUT', `输入不合规：${errors.join('；')}`, errors);
  if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 8)) {
    return fail('WEIYANG_METHOD_INVALID_INPUT', 'limit 必须为 1–8 的整数。');
  }
  try {
    if (input.op === 'map') {
      const view = methodMapView();
      return { ok: true, op: 'map', view, text: renderMap(view) };
    }
    if (input.op === 'explain') {
      if (typeof input.id !== 'string' || !input.id.trim()) return fail('WEIYANG_METHOD_INVALID_INPUT', 'explain 需要 id。');
      const card = getMethod(input.id);
      if (!card) return fail('WEIYANG_METHOD_UNKNOWN_ID', `未知方法 ID：${input.id}；可调用 weiyang_method{op:"map"}。`, [input.id]);
      return { ok: true, op: 'explain', card, text: renderExplain(card) };
    }
    if (input.op === 'select') {
      if (typeof input.situation !== 'string' || !input.situation.trim()) {
        return fail('WEIYANG_METHOD_INVALID_INPUT', 'select 需要非空 situation。');
      }
      const selection = selectMethods(input);
      return { ok: true, op: 'select', selection, text: renderSelection(selection) };
    }
    if (input.op === 'brief') {
      if (typeof input.situation !== 'string' || !input.situation.trim()) {
        return fail('WEIYANG_METHOD_INVALID_INPUT', 'brief 需要非空 situation。');
      }
      const brief = briefMethods(input);
      return { ok: true, op: 'brief', brief, text: brief.text };
    }
    if (input.op === 'audit') {
      if (typeof input.claim !== 'string' || !input.claim.trim()) {
        return fail('WEIYANG_METHOD_INVALID_INPUT', 'audit 需要非空 claim。');
      }
      const audit = auditMethod(input);
      return { ok: true, op: 'audit', audit, text: audit.text };
    }
    return fail('WEIYANG_METHOD_INVALID_INPUT', `未知 op：${String(input.op)}。`);
  } catch (error) {
    if (error instanceof MethodError) return fail(error.code, error.message, error.errors);
    return fail('WEIYANG_METHOD_FAILED', String(error?.message || error));
  }
}
