// Verification plan validation and the bundled example. A plan turns the
// Taihe-style frame/evidence/test/council/audit method into an executable gate:
// frame fields, evidence hashes, checks and approvals are all explicit JSON.
import { CHECK_OPS } from '../schema.js';
import { VERIFY_OPS } from '../taihe/verify/index.mjs';
import { sha256 } from '../taihe/core.js';
import { isPlainObject, validateAssertionList } from './assertions.js';

export const VERIFY_PLAN_VERSION = 1;
export const VERIFY_PLAN_MAX_BYTES = 1024 * 1024;
export const ALL_CHECK_OPS = Object.freeze([...CHECK_OPS, ...VERIFY_OPS]);

const TOP_LEVEL_KEYS = new Set(['version', 'name', 'claim', 'scope', 'criteria', 'evidence', 'checks', 'reviews']);
const CHECK_KINDS = new Set(['check', 'pnp-lfp', 'pnp-circuit', 'command', 'custom']);
const CHECK_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const SHA256_HEX = /^[0-9a-fA-F]{64}$/;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const COMMON_CHECK_KEYS = new Set(['id', 'kind', 'description', 'required', 'expect']);
const CHECK_SPECIFIC_KEYS = {
  check: new Set(['op', 'args']),
  'pnp-lfp': new Set(['args']),
  'pnp-circuit': new Set(['args']),
  command: new Set(['command', 'cwd', 'timeoutMs']),
  custom: new Set(['handler', 'args']),
};

export class VerificationPlanError extends Error {
  constructor(errors) {
    super(`invalid verification plan: ${errors.join('; ')}`);
    this.name = 'VerificationPlanError';
    this.code = 'WEIYANG_VERIFY_INVALID_PLAN';
    this.details = errors;
  }
}

function scanJson(value, path, errors, depth = 0) {
  if (depth > 40) {
    errors.push(`${path}: nesting is too deep`);
    return;
  }
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) errors.push(`${path}: number must be finite`);
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > 10000) {
      errors.push(`${path}: array exceeds 10000 items`);
      return;
    }
    value.forEach((item, index) => scanJson(item, `${path}[${index}]`, errors, depth + 1));
    return;
  }
  if (typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      errors.push(`${path}: must be a plain JSON object`);
      return;
    }
    for (const key of Object.keys(value)) {
      if (RESERVED_KEYS.has(key)) {
        errors.push(`${path}.${key}: reserved key`);
        continue;
      }
      scanJson(value[key], `${path}.${key}`, errors, depth + 1);
    }
    return;
  }
  errors.push(`${path}: unsupported JSON value (${typeof value})`);
}

function checkString(value, label, errors, { min = 1, max = 2000 } = {}) {
  if (typeof value !== 'string') {
    errors.push(`${label}: must be a string`);
    return false;
  }
  if (value.length < min || value.length > max) {
    errors.push(`${label}: length must be ${min}..${max}`);
    return false;
  }
  return true;
}

function checkBoolean(value, label, errors) {
  if (value !== undefined && typeof value !== 'boolean') errors.push(`${label}: must be boolean`);
}

function checkUniqueId(id, label, errors, seen) {
  if (!checkString(id, label, errors, { max: 80 })) return;
  if (!CHECK_ID.test(id)) {
    errors.push(`${label}: must match ${CHECK_ID}`);
    return;
  }
  if (seen.has(id)) errors.push(`${label}: duplicate id "${id}"`);
  seen.add(id);
}

function validateHash(value, label, errors) {
  if (value === undefined) return;
  if (typeof value !== 'string' || !SHA256_HEX.test(value)) {
    errors.push(`${label}: must be a 64-character hexadecimal sha256 digest`);
  }
}

function validateCheck(check, index, errors, seen) {
  const at = `plan.checks[${index}]`;
  if (!isPlainObject(check)) {
    errors.push(`${at}: must be an object`);
    return;
  }
  checkUniqueId(check.id, `${at}.id`, errors, seen);
  if (typeof check.kind !== 'string' || !CHECK_KINDS.has(check.kind)) {
    errors.push(`${at}.kind: must be one of ${[...CHECK_KINDS].join('|')}`);
    return;
  }
  const allowed = new Set([...COMMON_CHECK_KEYS, ...CHECK_SPECIFIC_KEYS[check.kind]]);
  for (const key of Object.keys(check)) {
    if (!allowed.has(key)) errors.push(`${at}.${key}: unknown field for kind=${check.kind}`);
  }
  if (check.description !== undefined) checkString(check.description, `${at}.description`, errors, { max: 1000 });
  checkBoolean(check.required, `${at}.required`, errors);

  if (check.kind === 'command') {
    if (typeof check.command === 'string') {
      checkString(check.command, `${at}.command`, errors, { max: 4000 });
    } else if (Array.isArray(check.command)) {
      if (check.command.length === 0 || check.command.length > 100) {
        errors.push(`${at}.command: array must contain 1..100 strings`);
      }
      check.command.forEach((part, partIndex) => checkString(part, `${at}.command[${partIndex}]`, errors, { max: 1000 }));
    } else {
      errors.push(`${at}.command: must be a string or an array of strings`);
    }
    if (check.cwd !== undefined) checkString(check.cwd, `${at}.cwd`, errors, { max: 500 });
    if (check.timeoutMs !== undefined) {
      if (!Number.isInteger(check.timeoutMs) || check.timeoutMs < 100 || check.timeoutMs > 600000) {
        errors.push(`${at}.timeoutMs: must be an integer in 100..600000`);
      }
    }
    if (check.expect !== undefined) validateAssertionList(check.expect, `${at}.expect`, errors);
    return;
  }

  if (check.expect === undefined) {
    errors.push(`${at}.expect: required for kind=${check.kind}`);
  } else {
    validateAssertionList(check.expect, `${at}.expect`, errors);
  }

  if (check.kind === 'check') {
    if (typeof check.op !== 'string' || !ALL_CHECK_OPS.includes(check.op)) {
      errors.push(`${at}.op: must be one of ${ALL_CHECK_OPS.join('|')}`);
    }
    if (check.args !== undefined && !isPlainObject(check.args)) errors.push(`${at}.args: must be an object`);
  } else if (check.kind === 'pnp-lfp' || check.kind === 'pnp-circuit') {
    if (!isPlainObject(check.args)) errors.push(`${at}.args: must be an object`);
  } else if (check.kind === 'custom') {
    checkString(check.handler, `${at}.handler`, errors, { max: 100 });
    if (check.args !== undefined && !isPlainObject(check.args)) errors.push(`${at}.args: must be an object`);
  }
}

function validateCriteria(criteria, errors, checkIds) {
  if (!Array.isArray(criteria)) {
    errors.push('plan.criteria: must be an array');
    return;
  }
  if (criteria.length > 100) errors.push('plan.criteria: exceeds 100 items');
  const seen = new Set();
  criteria.forEach((criterion, index) => {
    const at = `plan.criteria[${index}]`;
    if (!isPlainObject(criterion)) {
      errors.push(`${at}: must be an object`);
      return;
    }
    for (const key of Object.keys(criterion)) {
      if (!['id', 'statement', 'checks', 'required'].includes(key)) errors.push(`${at}.${key}: unknown field`);
    }
    checkUniqueId(criterion.id, `${at}.id`, errors, seen);
    checkString(criterion.statement, `${at}.statement`, errors, { max: 1000 });
    checkBoolean(criterion.required, `${at}.required`, errors);
    if (!Array.isArray(criterion.checks) || criterion.checks.length === 0 || criterion.checks.length > 50) {
      errors.push(`${at}.checks: must be an array of 1..50 check ids`);
    } else {
      for (const id of criterion.checks) {
        if (typeof id !== 'string' || !checkIds.has(id)) {
          errors.push(`${at}.checks: unknown check id ${JSON.stringify(id)}`);
        }
      }
    }
  });
}

function validateEvidence(evidence, errors) {
  if (!Array.isArray(evidence)) {
    errors.push('plan.evidence: must be an array');
    return;
  }
  if (evidence.length > 100) errors.push('plan.evidence: exceeds 100 items');
  const seen = new Set();
  evidence.forEach((entry, index) => {
    const at = `plan.evidence[${index}]`;
    if (!isPlainObject(entry)) {
      errors.push(`${at}: must be an object`);
      return;
    }
    for (const key of Object.keys(entry)) {
      if (!['id', 'type', 'path', 'text', 'sha256', 'required'].includes(key)) errors.push(`${at}.${key}: unknown field`);
    }
    checkUniqueId(entry.id, `${at}.id`, errors, seen);
    checkBoolean(entry.required, `${at}.required`, errors);
    validateHash(entry.sha256, `${at}.sha256`, errors);
    if (entry.type === 'file') {
      checkString(entry.path, `${at}.path`, errors, { max: 500 });
      if (entry.text !== undefined) errors.push(`${at}.text: not allowed when type=file`);
    } else if (entry.type === 'text') {
      checkString(entry.text, `${at}.text`, errors, { max: 8000 });
      if (entry.path !== undefined) errors.push(`${at}.path: not allowed when type=text`);
    } else {
      errors.push(`${at}.type: must be file or text`);
    }
  });
}

function validateReviews(reviews, errors) {
  if (!Array.isArray(reviews)) {
    errors.push('plan.reviews: must be an array');
    return;
  }
  if (reviews.length > 50) errors.push('plan.reviews: exceeds 50 items');
  const seen = new Set();
  reviews.forEach((review, index) => {
    const at = `plan.reviews[${index}]`;
    if (!isPlainObject(review)) {
      errors.push(`${at}: must be an object`);
      return;
    }
    for (const key of Object.keys(review)) {
      if (!['id', 'reviewer', 'role', 'decision', 'statement', 'required'].includes(key)) errors.push(`${at}.${key}: unknown field`);
    }
    checkUniqueId(review.id, `${at}.id`, errors, seen);
    checkBoolean(review.required, `${at}.required`, errors);
    checkString(review.reviewer, `${at}.reviewer`, errors, { max: 200 });
    if (review.role !== undefined) checkString(review.role, `${at}.role`, errors, { max: 200 });
    if (!['approve', 'reject', 'abstain'].includes(review.decision)) {
      errors.push(`${at}.decision: must be approve, reject, or abstain`);
    }
    checkString(review.statement, `${at}.statement`, errors, { max: 2000 });
  });
}

export function validateVerificationPlan(plan) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(plan)) {
    return { ok: false, errors: ['plan: must be a JSON object'], warnings };
  }
  scanJson(plan, 'plan', errors);
  if (errors.length) return { ok: false, errors, warnings };
  try {
    const serialized = JSON.stringify(plan);
    if (Buffer.byteLength(serialized, 'utf8') > VERIFY_PLAN_MAX_BYTES) {
      errors.push(`plan: serialized size exceeds ${VERIFY_PLAN_MAX_BYTES} bytes`);
    }
  } catch (error) {
    errors.push(`plan: is not JSON-serializable (${String(error?.message || error)})`);
  }

  for (const key of Object.keys(plan)) {
    if (!TOP_LEVEL_KEYS.has(key)) errors.push(`plan.${key}: unknown field`);
  }
  if (plan.version !== VERIFY_PLAN_VERSION) errors.push(`plan.version: must be ${VERIFY_PLAN_VERSION}`);
  checkString(plan.name, 'plan.name', errors, { max: 200 });
  checkString(plan.claim, 'plan.claim', errors, { max: 2000 });
  if (plan.scope !== undefined) checkString(plan.scope, 'plan.scope', errors, { max: 2000 });

  const checkIds = new Set();
  if (!Array.isArray(plan.checks) || plan.checks.length === 0 || plan.checks.length > 100) {
    errors.push('plan.checks: must be an array of 1..100 checks');
  } else {
    plan.checks.forEach((check, index) => validateCheck(check, index, errors, checkIds));
    if (plan.checks.some((check) => isPlainObject(check) && check.kind === 'command')) {
      warnings.push('plan contains command checks; they are blocked unless run with allowCommands: true');
    }
  }
  if (plan.criteria !== undefined) validateCriteria(plan.criteria, errors, checkIds);
  if (plan.evidence !== undefined) validateEvidence(plan.evidence, errors);
  if (plan.reviews !== undefined) validateReviews(plan.reviews, errors);

  return { ok: errors.length === 0, errors, warnings };
}

function numericReproExamplePlan() {
  const output = 'ALL PASSED=14 FAILED=0\n';
  const recorded = `expected stdout:\n${output}`;
  return {
    version: VERIFY_PLAN_VERSION,
    name: 'weiyang-verify-numeric-repro-example',
    claim: '有限示例：复跑脚本打印 ALL PASSED=14 FAILED=0，且其 stdout 的 sha256 与记录的期望值一致。',
    scope: '仅演示复跑对账模式：stdoutSha256 固定命令的标准输出字节，stdoutBytes 记录字节数；不证明脚本逻辑正确、数值真实或复核者独立。',
    evidence: [
      {
        id: 'recorded-output',
        type: 'text',
        text: recorded,
        sha256: sha256(recorded),
        required: true,
      },
    ],
    checks: [
      {
        id: 'repro-run',
        kind: 'command',
        description: 'Re-run the paired script and pin its exact stdout bytes.',
        command: ['node', '-e', `process.stdout.write(${JSON.stringify(output)})`],
        expect: [
          { path: 'exitCode', equals: 0 },
          { path: 'timedOut', equals: false },
          { path: 'stdout', equals: output },
          { path: 'stdoutSha256', equals: sha256(output) },
          { path: 'stdoutBytes', equals: Buffer.byteLength(output, 'utf8') },
          { path: 'stdoutTruncated', equals: false },
        ],
      },
    ],
    criteria: [
      { id: 'reproduced', statement: '命令退出 0，stdout 与记录字节逐字一致且哈希匹配。', checks: ['repro-run'] },
    ],
    reviews: [
      {
        id: 'example-review',
        reviewer: 'example-reviewer',
        role: 'example',
        decision: 'approve',
        statement: '示例审阅：只确认复跑对账闸门；不是独立验证。',
        required: true,
      },
    ],
  };
}

function basicExamplePlan() {
  const evidenceText = 'Weiyang verification example evidence v1';
  return {
    version: VERIFY_PLAN_VERSION,
    name: 'weiyang-verify-example',
    claim: '有限示例：2+2=4；由 p→q 与 p 可推出 q；XOR 的 NAND DAG 最小 4 门；5 点链上 0 可达 4。',
    scope: '仅验证示例中的有限输入与声明断言；不构成 P vs NP、渐近下界或任意输入正确性的证明。',
    evidence: [
      {
        id: 'example-evidence',
        type: 'text',
        text: evidenceText,
        sha256: sha256(evidenceText),
        required: true,
      },
    ],
    checks: [
      {
        id: 'math-eval',
        kind: 'check',
        op: 'math:eval',
        args: { expr: '2+2' },
        expect: [{ path: 'value', equals: '4' }],
      },
      {
        id: 'logic-valid',
        kind: 'check',
        op: 'logic:check',
        args: { given: ['p -> q', 'p'], assert: 'q' },
        expect: [
          { path: 'consistent', equals: true },
          { path: 'entail', equals: 'VALID' },
        ],
      },
      {
        id: 'dag-xor',
        kind: 'pnp-circuit',
        args: { action: 'dag', n: 2, truthTable: '0110' },
        expect: [
          { path: 'ok', equals: true },
          { path: 'minDagGates', equals: 4 },
        ],
      },
      {
        id: 'lfp-reach',
        kind: 'pnp-lfp',
        args: {
          domainSize: 5,
          facts: ['E(0,1)', 'E(1,2)', 'E(2,3)', 'E(3,4)'],
          rules: ['R(x,y) :- E(x,y)', 'R(x,z) :- R(x,y), E(y,z)'],
          query: 'R(0,4)',
        },
        expect: [
          { path: 'ok', equals: true },
          { path: 'converged', equals: true },
          { path: 'queryResult.holds', equals: true },
        ],
      },
    ],
    criteria: [
      { id: 'arithmetic', statement: '精确算术结果符合预期。', checks: ['math-eval'] },
      { id: 'logic', statement: '命题推理在给定前提下有效。', checks: ['logic-valid'] },
      { id: 'circuit', statement: 'XOR 的最小 NAND DAG 门数符合预期。', checks: ['dag-xor'] },
      { id: 'reachability', statement: '正 Datalog 链式可达性成立。', checks: ['lfp-reach'] },
    ],
    reviews: [
      {
        id: 'example-review',
        reviewer: 'example-reviewer',
        role: 'example',
        decision: 'approve',
        statement: '示例审阅：仅确认上述有限断言的范围；不是独立验证。',
        required: true,
      },
    ],
  };
}

export function exampleVerificationPlan(variant = 'basic') {
  return variant === 'numeric-repro' ? numericReproExamplePlan() : basicExamplePlan();
}
