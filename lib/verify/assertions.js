// Declarative assertions for weiyang_verify. Plans are plain JSON; these
// helpers keep the assertion language small, deterministic, and explainable.

export const ASSERTION_OPERATORS = Object.freeze([
  'equals', 'notEquals', 'exists', 'truthy', 'contains', 'matches',
  'gte', 'lte', 'gt', 'lt', 'length', 'in', 'type',
]);

const ASSERTION_KEYS = new Set(['path', ...ASSERTION_OPERATORS]);
const VALUE_TYPES = new Set(['string', 'number', 'boolean', 'object', 'array', 'null']);

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function valueType(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  return typeof value;
}

function deepEqual(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => deepEqual(item, right[index]));
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every((key) => Object.hasOwn(right, key) && deepEqual(left[key], right[key]));
  }
  return false;
}

/**
 * Parse a small JSON value path:
 *   value, value.0.ok, $.queryResult.holds, items[0].name, ["a.b"]
 * An empty path or "$" addresses the root value.
 */
export function parseValuePath(input = '') {
  if (input === null || input === undefined) return [];
  if (typeof input !== 'string') throw new Error('path must be a string');
  if (input === '' || input === '$') return [];
  if (input.includes('..')) throw new Error('empty path segment');
  let text = input;
  if (text.startsWith('$.')) text = text.slice(2);
  else if (text.startsWith('$[')) text = text.slice(1);
  else if (text.startsWith('$')) throw new Error('path must start with $., $[, a key, or [index]');
  if (!text || text.endsWith('.')) throw new Error('empty path segment');

  const tokens = [];
  let index = 0;
  while (index < text.length) {
    if (text[index] === '.') {
      index += 1;
      if (index >= text.length || text[index] === '.') throw new Error('empty path segment');
      continue;
    }
    if (text[index] === '[') {
      const close = text.indexOf(']', index + 1);
      if (close < 0) throw new Error('unclosed bracket');
      const inside = text.slice(index + 1, close);
      if (/^(0|[1-9]\d*)$/.test(inside)) {
        tokens.push(inside);
      } else if (
        inside.length >= 2
        && ((inside.startsWith('"') && inside.endsWith('"')) || (inside.startsWith("'") && inside.endsWith("'")))
      ) {
        const key = inside.slice(1, -1);
        if (!key) throw new Error('empty quoted key');
        tokens.push(key);
      } else {
        throw new Error(`bad bracket segment [${inside}]`);
      }
      index = close + 1;
      continue;
    }
    const key = /^[A-Za-z0-9_$-]+/.exec(text.slice(index));
    if (!key) throw new Error(`bad path at ${text.slice(index, index + 12)}`);
    tokens.push(key[0]);
    index += key[0].length;
  }
  return tokens;
}

export function getValueAtPath(value, path) {
  const tokens = Array.isArray(path) ? path : parseValuePath(path);
  let current = value;
  for (const token of tokens) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, token)) {
      return { found: false, value: undefined };
    }
    current = current[token];
  }
  return { found: true, value: current };
}

function reportValue(value) {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && value.length > 2000) {
    return { truncated: true, preview: value.slice(0, 2000) };
  }
  try {
    const serialized = JSON.stringify(value);
    if (serialized && serialized.length > 4000) {
      return { truncated: true, preview: serialized.slice(0, 4000) };
    }
  } catch {
    // Non-JSON handler values are summarized by String below.
    return { truncated: true, preview: String(value).slice(0, 4000) };
  }
  return value;
}

export function evaluateAssertions(value, assertions) {
  const results = [];
  let allPassed = true;

  for (const assertion of assertions) {
    const path = assertion.path === undefined ? '$' : assertion.path;
    const { found, value: actual } = getValueAtPath(value, path);
    const failures = [];
    const requireFound = (operator) => {
      if (!found) {
        failures.push(`${operator}: path not found`);
        return false;
      }
      return true;
    };

    if (Object.hasOwn(assertion, 'exists')) {
      if (found !== assertion.exists) failures.push(`exists: expected ${assertion.exists}, got ${found}`);
    }
    if (Object.hasOwn(assertion, 'equals') && requireFound('equals') && !deepEqual(actual, assertion.equals)) {
      failures.push('equals: value differs');
    }
    if (Object.hasOwn(assertion, 'notEquals') && requireFound('notEquals') && deepEqual(actual, assertion.notEquals)) {
      failures.push('notEquals: values are equal');
    }
    if (Object.hasOwn(assertion, 'truthy') && requireFound('truthy') && Boolean(actual) !== assertion.truthy) {
      failures.push(`truthy: expected ${assertion.truthy}, got ${Boolean(actual)}`);
    }
    if (Object.hasOwn(assertion, 'contains') && requireFound('contains')) {
      const expected = assertion.contains;
      if (typeof actual === 'string' && typeof expected === 'string') {
        if (!actual.includes(expected)) failures.push('contains: substring not found');
      } else if (Array.isArray(actual)) {
        if (!actual.some((item) => deepEqual(item, expected))) failures.push('contains: array item not found');
      } else {
        failures.push('contains: actual value is neither a string nor an array');
      }
    }
    if (Object.hasOwn(assertion, 'matches') && requireFound('matches')) {
      if (typeof actual !== 'string') {
        failures.push('matches: actual value is not a string');
      } else {
        let matched = false;
        try { matched = new RegExp(assertion.matches).test(actual); } catch { matched = false; }
        if (!matched) failures.push('matches: pattern does not match');
      }
    }
    for (const operator of ['gte', 'lte', 'gt', 'lt']) {
      if (!Object.hasOwn(assertion, operator)) continue;
      if (!requireFound(operator)) continue;
      if (typeof actual !== 'number' || !Number.isFinite(actual)) {
        failures.push(`${operator}: actual value is not a finite number`);
        continue;
      }
      const expected = assertion[operator];
      const ok = operator === 'gte' ? actual >= expected
        : operator === 'lte' ? actual <= expected
          : operator === 'gt' ? actual > expected
            : actual < expected;
      if (!ok) failures.push(`${operator}: ${actual} vs ${expected}`);
    }
    if (Object.hasOwn(assertion, 'length') && requireFound('length')) {
      if (typeof actual !== 'string' && !Array.isArray(actual)) {
        failures.push('length: actual value has no length');
      } else {
        const length = actual.length;
        const expected = assertion.length;
        if (typeof expected === 'number') {
          if (length !== expected) failures.push(`length: expected ${expected}, got ${length}`);
        } else {
          if (expected.gte !== undefined && length < expected.gte) failures.push(`length: ${length} < ${expected.gte}`);
          if (expected.lte !== undefined && length > expected.lte) failures.push(`length: ${length} > ${expected.lte}`);
        }
      }
    }
    if (Object.hasOwn(assertion, 'in') && requireFound('in')) {
      if (!Array.isArray(assertion.in) || !assertion.in.some((item) => deepEqual(actual, item))) {
        failures.push('in: value not found in allowed list');
      }
    }
    if (Object.hasOwn(assertion, 'type') && requireFound('type') && valueType(actual) !== assertion.type) {
      failures.push(`type: expected ${assertion.type}, got ${valueType(actual)}`);
    }

    const passed = failures.length === 0;
    if (!passed) allPassed = false;
    const item = { path, passed };
    if (found && actual !== undefined) item.actual = reportValue(actual);
    if (failures.length) item.failures = failures;
    results.push(item);
  }

  return { passed: allPassed, results };
}

export function validateAssertionList(list, label, errors) {
  if (!Array.isArray(list) || list.length === 0 || list.length > 50) {
    errors.push(`${label}: must be an array of 1..50 assertions`);
    return;
  }
  list.forEach((assertion, index) => {
    const at = `${label}[${index}]`;
    if (!isPlainObject(assertion)) {
      errors.push(`${at}: must be an object`);
      return;
    }
    for (const key of Object.keys(assertion)) {
      if (!ASSERTION_KEYS.has(key)) errors.push(`${at}.${key}: unknown field`);
    }
    if (Object.hasOwn(assertion, 'path')) {
      if (typeof assertion.path !== 'string' || assertion.path.length > 300) {
        errors.push(`${at}.path: must be a string of at most 300 characters`);
      } else {
        try { parseValuePath(assertion.path); } catch (error) {
          errors.push(`${at}.path: ${String(error?.message || error)}`);
        }
      }
    }
    const operators = ASSERTION_OPERATORS.filter((operator) => Object.hasOwn(assertion, operator));
    if (operators.length === 0) errors.push(`${at}: needs at least one assertion operator`);
    for (const operator of operators) {
      const value = assertion[operator];
      if ((operator === 'exists' || operator === 'truthy') && typeof value !== 'boolean') {
        errors.push(`${at}.${operator}: must be boolean`);
      } else if (['gte', 'lte', 'gt', 'lt'].includes(operator) && (typeof value !== 'number' || !Number.isFinite(value))) {
        errors.push(`${at}.${operator}: must be a finite number`);
      } else if (operator === 'matches') {
        if (typeof value !== 'string' || value.length === 0 || value.length > 1000) {
          errors.push(`${at}.matches: must be a non-empty regex string of at most 1000 characters`);
        } else {
          try { new RegExp(value); } catch (error) {
            errors.push(`${at}.matches: invalid regular expression (${String(error?.message || error)})`);
          }
        }
      } else if (operator === 'contains') {
        if (typeof value === 'string') {
          if (value.length > 2000) errors.push(`${at}.contains: string is too long`);
        } else if (Array.isArray(value)) {
          if (value.length > 100) errors.push(`${at}.contains: array exceeds 100 items`);
        } else {
          errors.push(`${at}.contains: must be a string or array`);
        }
      } else if (operator === 'in') {
        if (!Array.isArray(value) || value.length === 0 || value.length > 100) {
          errors.push(`${at}.in: must be an array of 1..100 values`);
        }
      } else if (operator === 'type') {
        if (typeof value !== 'string' || !VALUE_TYPES.has(value)) {
          errors.push(`${at}.type: must be one of ${[...VALUE_TYPES].join('|')}`);
        }
      } else if (operator === 'length') {
        if (typeof value === 'number') {
          if (!Number.isInteger(value) || value < 0) errors.push(`${at}.length: expected a non-negative integer`);
        } else if (isPlainObject(value)) {
          const keys = Object.keys(value);
          const allowed = new Set(['gte', 'lte']);
          for (const key of keys) {
            if (!allowed.has(key)) errors.push(`${at}.length.${key}: unknown field`);
            else if (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0) {
              errors.push(`${at}.length.${key}: must be a non-negative number`);
            }
          }
          if (!keys.some((key) => allowed.has(key))) errors.push(`${at}.length: needs gte or lte`);
        } else {
          errors.push(`${at}.length: must be a non-negative integer or {gte,lte}`);
        }
      }
    }
  });
}
