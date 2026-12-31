// Shared pure helpers for the Taihe plugin: canonical JSON, payload hashing,
// a conservative JSON-schema subset validator, secret screening, audit
// protocols, approval parsing, and artifact normalization.
import { createHash } from 'node:crypto';

export const LIMITS = Object.freeze({
  text: 4000,
  short: 200,
  subject: 100,
  item: 1000,
  items: 30,
  list: 20,
  requestId: 120,
});

export const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] === undefined) continue;
      out[key] = canonicalize(value[key]);
    }
    return out;
  }
  return value;
}

export function stableStringify(value) {
  return JSON.stringify(canonicalize(value));
}

export function sha256(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function payloadHash(tool, input) {
  const { requestId: _requestId, ...payload } = isPlainObject(input) ? input : {};
  return sha256(`${tool}\n${stableStringify(payload)}`);
}

export function hasReservedKeys(value) {
  if (Array.isArray(value)) return value.some(hasReservedKeys);
  if (!isPlainObject(value)) return false;
  for (const key of Object.keys(value)) {
    if (RESERVED_KEYS.has(key)) return true;
    if (hasReservedKeys(value[key])) return true;
  }
  return false;
}

function typeOf(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function matchesType(schemaType, value) {
  const actual = typeOf(value);
  if (Array.isArray(schemaType)) {
    return schemaType.some((one) => one === actual || (one === 'number' && actual === 'integer'));
  }
  return schemaType === actual || (schemaType === 'number' && actual === 'integer');
}

// Validates the JSON-Schema subset used by this plugin's operation schemas.
// The DSH tool registry validates the outer dispatcher schema; this validator
// gives the same field-level feedback for op-specific args.
export function validateSchema(schema, value, path = 'args') {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;
  if (schema.type !== undefined && !matchesType(schema.type, value)) {
    errors.push(`${path}: expected ${Array.isArray(schema.type) ? schema.type.join('|') : schema.type}, got ${typeOf(value)}`);
    return errors;
  }
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    errors.push(`${path}: must be one of ${schema.enum.join(', ')}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: must be at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: must be at most ${schema.maxLength} characters`);
    if (schema.pattern !== undefined && !(new RegExp(schema.pattern).test(value))) errors.push(`${path}: must match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: must have at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: must have at most ${schema.maxItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set();
      for (let index = 0; index < value.length; index += 1) {
        const key = stableStringify(value[index]);
        if (seen.has(key)) errors.push(`${path}[${index}]: duplicate item`);
        seen.add(key);
      }
    }
    if (schema.items) {
      value.forEach((item, index) => {
        errors.push(...validateSchema(schema.items, item, `${path}[${index}]`));
      });
    }
  }
  if (isPlainObject(value)) {
    const props = schema.properties || {};
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) errors.push(`${path}.${key}: required`);
    }
    for (const [key, child] of Object.entries(value)) {
      if (RESERVED_KEYS.has(key)) {
        errors.push(`${path}.${key}: reserved key`);
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        if (child === undefined) {
          if ((schema.required || []).includes(key)) errors.push(`${path}.${key}: required`);
          continue;
        }
        errors.push(...validateSchema(props[key], child, `${path}.${key}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}.${key}: unknown field`);
      }
    }
  }
  return errors;
}

const SECRET_PATTERNS = [
  ['private-key', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/],
  ['sk-token', /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ['github-token', /\bgh[pousr]_[A-Za-z0-9]{25,}\b/],
  ['aws-access-key', /\bAKIA[0-9A-Z]{16}\b/],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/i],
  ['credential-url', /:\/\/[^/\s:@]+:[^/\s@]+@/],
  ['secret-assignment', /\b(?:password|passwd|api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|client[_-]?secret)\s*[:=]\s*["']?[^\s"',;]{6,}/i],
];

const SECRET_INVISIBLE_RE = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu;
const SECRET_FIELD_RE = /(password|secret|api[_-]?key|token)/i;

function secretScanVariants(text) {
  const normalized = text.normalize('NFKC');
  return new Set([text, normalized, normalized.replace(SECRET_INVISIBLE_RE, '').replace(/\p{M}/gu, '')]);
}

function secretKindOf(text) {
  for (const variant of secretScanVariants(text)) {
    for (const [kind, pattern] of SECRET_PATTERNS) {
      if (pattern.test(variant)) return kind;
    }
  }
  return null;
}

function secretNamedField(key) {
  return [...secretScanVariants(key)].some((variant) => SECRET_FIELD_RE.test(variant));
}

function secretValueHasSubstance(value) {
  if (typeof value === 'string') return value.length >= 6;
  if (typeof value === 'number') return String(value).length >= 6;
  if (Array.isArray(value)) return value.some(secretValueHasSubstance);
  if (isPlainObject(value)) return Object.values(value).some(secretValueHasSubstance);
  return false;
}

// Returns the first credential-shaped field without echoing its value.
export function findSecretLike(value, path = 'args') {
  if (typeof value === 'string') {
    const kind = secretKindOf(value);
    return kind ? { path, kind } : null;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const hit = findSecretLike(value[index], `${path}[${index}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (secretNamedField(key) && secretValueHasSubstance(child)) {
        return { path: `${path}.${key}`, kind: 'secret-named-field' };
      }
      const hit = findSecretLike(child, `${path}.${key}`);
      if (hit) return hit;
    }
  }
  return null;
}

export const AUDIT_CATALOG = Object.freeze([
  'sensual', 'illwill', 'sloth', 'restless', 'doubt',
  'greed', 'aversion', 'delusion',
  'evidence', 'counterexample', 'cost', 'safety', 'handoff', 'coverage', 'artifact',
]);

export const AUDIT_PROTOCOLS = Object.freeze({
  five_hindrances: Object.freeze(['sensual', 'illwill', 'sloth', 'restless', 'doubt']),
  three_poisons: Object.freeze(['greed', 'aversion', 'delusion']),
  delivery: Object.freeze(['evidence', 'counterexample', 'cost', 'safety', 'handoff']),
});

export function auditSlots(protocol, scope) {
  if (Object.prototype.hasOwnProperty.call(AUDIT_PROTOCOLS, protocol)) {
    return { ok: true, slots: [...AUDIT_PROTOCOLS[protocol]] };
  }
  if (protocol !== 'custom') return { ok: false, error: 'protocol must be five_hindrances, three_poisons, delivery, or custom' };
  if (!Array.isArray(scope) || scope.length < 3 || scope.length > 10) {
    return { ok: false, error: 'custom protocol needs scope with 3–10 unique check ids' };
  }
  if (new Set(scope).size !== scope.length) return { ok: false, error: 'custom scope contains duplicate ids' };
  const unknown = scope.filter((id) => !AUDIT_CATALOG.includes(id));
  if (unknown.length) return { ok: false, error: `custom scope has unknown ids: ${unknown.join(', ')}` };
  return { ok: true, slots: [...scope] };
}

// Conservative approval parser: only an explicit affirmative beginning counts.
export function parseApproval(value) {
  if (typeof value !== 'string') return { approved: false, state: 'missing' };
  const text = value.normalize('NFKC').trim();
  if (!text) return { approved: false, state: 'missing' };
  const negative = /(pending|awaiting|tbd|todo|unapproved|not\s+approved|rejected|denied|declined|disapproved|maybe|perhaps|未批|待批|待审|未审|未批准|未同意|拒绝|否决|驳回|不同意|[?？])/i;
  if (negative.test(text)) return { approved: false, state: 'not-approved' };
  const positive = /^(approved|approve|accept|accepted|批准|已批准|同意|已同意|通过|已通过)(?:\b|[：:，,。.!！\s—-]|$)/i;
  return positive.test(text) ? { approved: true, state: 'approved' } : { approved: false, state: 'not-approved' };
}

export function normalizeArtifact(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export const REQUEST_KINDS = Object.freeze(['general', 'academic', 'personal_religious', 'personal_legal_medical_safety', 'crisis']);

export function sensitivityRank(kind) {
  if (kind === 'personal_religious') return 1;
  if (kind === 'personal_legal_medical_safety') return 2;
  if (kind === 'crisis') return 3;
  return 0;
}

export function isPersonalKind(kind) {
  return sensitivityRank(kind) > 0;
}

export function normalizeSubject(value) {
  const subject = value === undefined || value === null || value === '' ? 'default' : value;
  if (typeof subject !== 'string') return { ok: false, error: 'subject must be a non-empty string' };
  const trimmed = subject.trim();
  if (!trimmed || trimmed.length > LIMITS.subject) return { ok: false, error: `subject must be 1–${LIMITS.subject} characters` };
  if (RESERVED_KEYS.has(trimmed)) return { ok: false, error: 'subject is a reserved key' };
  return { ok: true, subject: trimmed };
}

export function normalizeRequestId(value) {
  if (value === undefined || value === null) return { ok: true, requestId: null };
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(value)) {
    return { ok: false, error: 'requestId must match ^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$' };
  }
  return { ok: true, requestId: value };
}

export function validationFailure(tool, errors) {
  const missing = [];
  const invalid = [];
  for (const error of errors) {
    if (/: required$/.test(error)) {
      const field = error.replace(/^[^.]*\./, '').replace(/: required$/, '');
      missing.push(field);
    } else invalid.push(error);
  }
  return {
    ok: false,
    error: 'TAIHE_INVALID_INPUT',
    text: `${tool} 未执行：输入不合规。${missing.length ? `缺少字段：${missing.join(', ')}。` : ''}${invalid.length ? `无效字段：${invalid.join('；')}。` : ''}`,
    missing,
    invalid,
  };
}

export const ok = (fields) => ({ ok: true, ...fields });
export const fail = (error, text, extra = {}) => ({ ok: false, error, text, missing: [], invalid: [], ...extra });
