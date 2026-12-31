// Deterministic, extractive "task-sufficient gist" proxy for the old
// "得言取意" problem. It selects verbatim source units under a character budget;
// it does not generate, model attention, or persist anything.
import { createHash } from 'node:crypto';

export const GIST_LIMITS = Object.freeze({
  text: 60000,
  question: 2000,
  minBudget: 40,
  maxBudget: 4000,
  defaultBudget: 320,
});

const KEYS = new Set(['text', 'question', 'budget']);
const CRITICAL_TYPES = new Set(['rule', 'exception', 'condition', 'quantity', 'negation', 'uncertainty']);

const CUES = [
  ['rule', /(?:必须|不得|禁止|严禁|应当|应该|须|务必|只能|仅限|仅可|只可|要求|规定|\b(?:must|shall|required|prohibited|forbidden|only)\b)/iu, 4],
  ['exception', /(?:除非|除外|例外|但是|然而|不过|但(?:是)?|except|unless|however|\bbut\b|excluding)/iu, 3.5],
  ['condition', /(?:如果|若|当|只要|只有|否则|一旦|在.{0,20}(?:时|情况下)|\b(?:if|when|provided|unless)\b|in case)/iu, 3],
  ['quantity', /(?:\d+(?:[.,]\d+)?\s*(?:%|％|元|万元|天|小时|分钟|次|人|个|项|年|月|日|GB|MB|ms|s|kg|km)?|百分之[零一二三四五六七八九十百千万]+)/iu, 2.5],
  ['negation', /(?:不(?!过)|没|无|未(?!来)|勿|非(?!常)|否|\b(?:not|no|never|none|cannot|can't|don't|doesn't)\b)/iu, 2],
  ['uncertainty', /(?:可能|也许|或许|大约|估计|待定|尚不确定|未知|\b(?:may|might|maybe|approximately|unknown|tbd)\b)/iu, 1.5],
  ['definition', /(?:是指|指的是|定义为|意味着|\b(?:means|refers to|defined as)\b)/iu, 2],
  ['procedure', /(?:步骤|流程|首先|然后|最后|第一步|\b(?:step|first|then)\b)/iu, 2],
  ['heading', /(?:^#{1,6}\s|^第[一二三四五六七八九十百0-9]+[章节条])/u, 1],
];

const FILLER = /^(?:你好|您好|谢谢|感谢(?:阅读|关注)?|仅供参考|供参考|综上所述|总而言之|如前(?:所述|文所述)|以下(?:为|是))[。！!.，,\s]*$/u;

const EN_STOP = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'for', 'from', 'i', 'in', 'is', 'it',
  'its', 'of', 'on', 'or', 'our', 'that', 'the', 'their', 'this', 'to', 'was', 'we', 'what', 'when',
  'where', 'which', 'who', 'will', 'with', 'you', 'your', 'how', 'why', 'about', 'not', 'no',
]);

const ZH_STOP_BIGRAMS = new Set([
  '哪些', '什么', '如何', '是否', '可以', '能够', '需要', '应该', '我们', '你们', '他们', '这个', '那个',
  '其中', '关于', '以及', '一个', '一种', '如果', '因为', '所以', '但是', '然后', '还是', '或者', '并且',
  '而且', '对于', '通过', '进行', '有关', '下列', '以下', '上述', '这里', '那里', '这种', '那种', '的话',
  '问题', '请问', '想要', '希望', '一下', '帮我', '告诉我',
]);

function round(value, digits = 3) {
  return Number(value.toFixed(digits));
}

function invalid(text) {
  return {
    ok: false,
    error: 'WEIYANG_GIST_INVALID_INPUT',
    text: `weiyang_gist 未执行：${text}`,
    complete: false,
    gist: '',
    kept: [],
    droppedCritical: [],
    warnings: [],
  };
}

export function splitGistUnits(text) {
  const normalized = String(text).replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];
  const out = [];
  for (const line of normalized.split(/\n+/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Keep sentence-ending punctuation; split only at safe boundaries.
    const parts = trimmed.split(/(?<=[。！？!?；;])\s*|(?<=[.!?])\s+(?=[A-Z0-9"'“”‘’\u3400-\u9fff])/u);
    for (const part of parts) {
      const unit = part.trim();
      if (unit) out.push(unit);
    }
  }
  return out;
}

export function extractGistTerms(text) {
  const lower = String(text).toLowerCase();
  const terms = new Set();
  for (const word of lower.match(/[a-z0-9][a-z0-9_.-]*/g) || []) {
    if (word.length >= 2 && !EN_STOP.has(word)) terms.add(word);
  }
  for (const run of lower.match(/[\u3400-\u9fff]+/g) || []) {
    if (run.length === 1) {
      terms.add(run);
      continue;
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      const bigram = run.slice(index, index + 2);
      if (!ZH_STOP_BIGRAMS.has(bigram)) terms.add(bigram);
    }
  }
  return [...terms];
}

function classifyUnit(text) {
  const found = [];
  let cueWeight = 0;
  for (const [type, pattern, weight] of CUES) {
    if (pattern.test(text)) {
      found.push(type);
      cueWeight += weight;
    }
  }
  return { found, cueWeight };
}

function renderText(result) {
  const lines = [];
  lines.push(result.gist ? `【得言取意】\n${result.gist}` : '【得言取意】\n（无完整原句可放入预算）');
  lines.push(`预算：${result.metrics.gistChars}/${result.metrics.budget} 字符；保留原句 ${result.metrics.keptCount}/${result.metrics.unitCount} 个；压缩比 ${result.metrics.compressionRatio}。`);
  lines.push(result.complete
    ? '完整性：预算内未丢弃带规则/例外/条件/数量/否定/不确定线索的单元；这仍不等于语义充分。'
    : `完整性：不完整；有 ${result.droppedCritical.length} 个高优先原句未放入预算。`);
  if (result.droppedCritical.length > 0) {
    lines.push(`未保单元：${result.droppedCritical.map((entry) => `#${entry.i}`).join(', ')}。`);
  }
  if (result.warnings.length > 0) lines.push(`提示：${result.warnings.join(' ')}`);
  return lines.join('\n');
}

export function compressGist(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid('参数必须是对象。');
  const extra = Object.keys(raw).filter((key) => !KEYS.has(key));
  if (extra.length > 0) return invalid(`未知字段 ${extra.join(', ')}；只接受 text、question、budget。`);
  if (typeof raw.text !== 'string' || !raw.text.trim()) return invalid('text 必须是非空字符串。');
  if (typeof raw.question !== 'string' || !raw.question.trim()) return invalid('question 必须是非空字符串，用来说明此刻要保留什么“意”。');
  if (raw.text.length > GIST_LIMITS.text) return invalid(`text 超过 ${GIST_LIMITS.text} 字符上限。`);
  if (raw.question.length > GIST_LIMITS.question) return invalid(`question 超过 ${GIST_LIMITS.question} 字符上限。`);
  const budget = raw.budget === undefined ? GIST_LIMITS.defaultBudget : raw.budget;
  if (!Number.isInteger(budget) || budget < GIST_LIMITS.minBudget || budget > GIST_LIMITS.maxBudget) {
    return invalid(`budget 必须是 ${GIST_LIMITS.minBudget}–${GIST_LIMITS.maxBudget} 的整数。`);
  }

  const sourceText = raw.text;
  const units = splitGistUnits(sourceText);
  if (units.length === 0) return invalid('text 没有可抽取的非空单元。');
  const queryTerms = extractGistTerms(raw.question);
  const unitTerms = units.map((unit) => new Set(extractGistTerms(unit)));
  const documentFrequency = new Map();
  for (const terms of unitTerms) {
    for (const term of terms) documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
  }
  const weightedQuery = queryTerms.map((term) => ({
    term,
    weight: 1 + Math.log((units.length + 1) / ((documentFrequency.get(term) || 0) + 1)),
  }));

  const rows = units.map((text, index) => {
    const cues = classifyUnit(text);
    const hits = weightedQuery.filter((entry) => unitTerms[index].has(entry.term));
    const queryScore = hits.reduce((sum, entry) => sum + entry.weight, 0);
    const coverage = weightedQuery.length === 0 ? 0 : hits.length / weightedQuery.length;
    const position = index === 0 ? 0.6 : index === units.length - 1 ? 0.3 : 0;
    const isFiller = FILLER.test(text);
    const filler = isFiller ? -3 : 0;
    const score = round(queryScore * 2.2 + coverage * 2 + cues.cueWeight + position + filler);
    const critical = cues.found.some((type) => CRITICAL_TYPES.has(type));
    const reasons = [...cues.found];
    for (const hit of hits.slice(0, 4)) reasons.push(`query:${hit.term}`);
    if (index === 0) reasons.push('position:first');
    if (index === units.length - 1) reasons.push('position:last');
    if (filler < 0) reasons.push('filler');
    return { i: index + 1, index, text, chars: text.length, score, critical, filler: isFiller, reasons };
  });

  const ranked = [...rows].sort((a, b) => (
    Number(b.critical) - Number(a.critical)
    || b.score - a.score
    || a.index - b.index
  ));
  const selected = new Set();
  let used = 0;
  const droppedCritical = [];
  for (const row of ranked) {
    if (row.filler) continue;
    const needed = row.chars + (selected.size > 0 ? 1 : 0);
    if (used + needed <= budget) {
      selected.add(row.index);
      used += needed;
    } else if (row.critical) {
      droppedCritical.push({ i: row.i, text: row.text, chars: row.chars, reasons: row.reasons });
    }
  }

  const kept = [...selected].sort((a, b) => a - b).map((index) => {
    const row = rows[index];
    return { i: row.i, text: row.text, chars: row.chars, score: row.score, critical: row.critical, reasons: row.reasons };
  });
  const gist = kept.map((entry) => entry.text).join('\n');
  const complete = droppedCritical.length === 0;
  const sourceHash = createHash('sha256').update(sourceText, 'utf8').digest('hex');
  const metrics = {
    inputChars: sourceText.length,
    questionChars: raw.question.length,
    unitCount: units.length,
    keptCount: kept.length,
    keptCritical: kept.filter((entry) => entry.critical).length,
    criticalUnits: rows.filter((row) => row.critical).length,
    gistChars: gist.length,
    budget,
    compressionRatio: sourceText.length === 0 ? 0 : round(gist.length / sourceText.length, 4),
  };
  const warnings = [
    '抽取式代理：只保留、排序原句，不生成语义结论；任务充分性仍需按问题复核。',
    '关键词显著性是词面与规则线索，不是 transformer 注意力权重，也不验证道家修行或“忘我”。',
  ];
  if (!complete) warnings.push('预算不足：未保留全部规则/例外/条件/数量/否定/不确定线索，不能当作完整摘要。');
  if (kept.length === 0) warnings.push('没有任何完整原句能放入预算；请提高 budget 或先拆分超长句。');

  const result = {
    ok: true,
    complete,
    gist,
    kept,
    droppedCritical,
    sourceHash,
    metrics,
    warnings,
  };
  return { ...result, text: renderText(result) };
}
