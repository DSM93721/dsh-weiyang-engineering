// Executable verification runner. It turns a declarative verification plan into
// a machine-readable report: run deterministic checks, verify evidence hashes,
// optionally run explicitly permitted commands, evaluate review/approval gates,
// and aggregate required criteria into passed/failed/blocked.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { CHECK_OPS } from '../schema.js';
import { runCheck } from '../check.js';
import { runVerify, VERIFY_OPS } from '../taihe/verify/index.mjs';
import { runDatalog } from '../pnp/lfp.js';
import { executeCircuit } from '../pnp/circuit.js';
import { sha256, stableStringify } from '../taihe/core.js';
import {
  VerificationPlanError,
  validateVerificationPlan,
} from './plan.js';
import { evaluateAssertions } from './assertions.js';

export const VERIFY_EXIT_CODES = Object.freeze({ passed: 0, failed: 1, blocked: 2, invalid: 3 });
export const MAX_EVIDENCE_BYTES = 8 * 1024 * 1024;
export const MAX_COMMAND_OUTPUT = 16 * 1024;
const DEFAULT_COMMAND_TIMEOUT_MS = 60_000;

const DEFAULT_COMMAND_EXPECT = Object.freeze([
  { path: 'exitCode', equals: 0 },
  { path: 'timedOut', equals: false },
]);

function within(root, target) {
  const rel = relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function realPathOrNull(target) {
  try { return realpathSync(target); } catch { return null; }
}

function prepareContext(options = {}) {
  const cwdInput = typeof options.cwd === 'string' && options.cwd.trim() ? options.cwd : process.cwd();
  const cwd = resolve(cwdInput);
  const root = typeof options.root === 'string' && options.root.trim() ? resolve(options.root) : null;
  let rootReal = null;
  if (root) {
    rootReal = realPathOrNull(root);
    if (!rootReal) throw new Error(`verification root does not exist: ${root}`);
    const cwdReal = realPathOrNull(cwd);
    if ((!within(root, cwd) && !(cwdReal && within(rootReal, cwdReal))) || (cwdReal && !within(rootReal, cwdReal))) {
      throw new Error(`verification cwd escapes root: ${cwd}`);
    }
  }
  let cwdStat;
  try { cwdStat = statSync(cwd); } catch { throw new Error(`verification cwd does not exist: ${cwd}`); }
  if (!cwdStat.isDirectory()) throw new Error(`verification cwd is not a directory: ${cwd}`);
  if (options.allowCommands !== undefined && typeof options.allowCommands !== 'boolean') {
    throw new Error('allowCommands must be boolean');
  }
  if (options.handlers !== undefined && (options.handlers === null || typeof options.handlers !== 'object' || Array.isArray(options.handlers))) {
    throw new Error('handlers must be an object of functions');
  }
  return {
    cwd,
    root,
    rootReal,
    allowCommands: options.allowCommands === true,
    handlers: options.handlers || {},
  };
}

function resolvePath(raw, base, context, label) {
  const target = resolve(base, raw);
  if (context.root) {
    const real = realPathOrNull(target);
    if (!within(context.root, target) || (real && !within(context.rootReal, real))) {
      const error = new Error(`${label} escapes verification root`);
      error.code = 'VERIFY_PATH_OUTSIDE_ROOT';
      throw error;
    }
  }
  return target;
}

function failEntry(base, code, message) {
  return { ...base, status: 'failed', error: code, message: String(message || code) };
}

function inspectEvidence(entry, context) {
  const base = { id: entry.id, type: entry.type, required: entry.required !== false };
  try {
    let digest;
    let bytes;
    if (entry.type === 'text') {
      digest = sha256(entry.text);
      bytes = Buffer.byteLength(entry.text, 'utf8');
    } else {
      const file = resolvePath(entry.path, context.cwd, context, 'evidence.path');
      base.path = file;
      let stat;
      try {
        stat = statSync(file);
      } catch (error) {
        if (error?.code === 'ENOENT') return failEntry(base, 'EVIDENCE_NOT_FOUND', `file does not exist: ${file}`);
        throw error;
      }
      if (!stat.isFile()) return failEntry(base, 'EVIDENCE_NOT_FILE', `not a regular file: ${file}`);
      if (stat.size > MAX_EVIDENCE_BYTES) return failEntry(base, 'EVIDENCE_TOO_LARGE', `file exceeds ${MAX_EVIDENCE_BYTES} bytes`);
      digest = createHash('sha256').update(readFileSync(file)).digest('hex');
      bytes = stat.size;
    }
    base.sha256 = digest;
    base.bytes = bytes;
    if (entry.sha256 !== undefined) {
      base.expectedSha256 = entry.sha256.toLowerCase();
      if (digest !== base.expectedSha256) {
        return failEntry(base, 'EVIDENCE_SHA256_MISMATCH', `expected ${base.expectedSha256}, got ${digest}`);
      }
    }
    return { ...base, status: 'passed' };
  } catch (error) {
    if (error?.code === 'VERIFY_PATH_OUTSIDE_ROOT') {
      return { ...base, status: 'blocked', error: 'PATH_OUTSIDE_ROOT', message: String(error.message) };
    }
    return failEntry(base, 'EVIDENCE_READ_FAILED', String(error?.message || error));
  }
}

function evaluateReview(review) {
  const base = {
    id: review.id,
    reviewer: review.reviewer,
    ...(review.role !== undefined ? { role: review.role } : {}),
    decision: review.decision,
    statement: review.statement,
    required: review.required !== false,
  };
  const status = review.decision === 'approve' ? 'passed'
    : review.decision === 'reject' ? 'failed'
      : 'blocked';
  return { ...base, status };
}

function evaluateCriterion(criterion, checksById) {
  const linked = criterion.checks.map((id) => checksById.get(id));
  const failed = linked.some((check) => check && check.status === 'failed');
  const blocked = linked.some((check) => !check || check.status === 'blocked');
  const status = failed ? 'failed'
    : blocked ? 'blocked'
      : linked.every((check) => check.status === 'passed') ? 'passed' : 'blocked';
  return {
    id: criterion.id,
    statement: criterion.statement,
    checks: [...criterion.checks],
    required: criterion.required !== false,
    status,
  };
}

export function runCommand(check, context) {
  return new Promise((resolvePromise) => {
    let cwd;
    try {
      cwd = resolvePath(check.cwd === undefined ? context.cwd : check.cwd, context.cwd, context, 'command.cwd');
      const stat = statSync(cwd);
      if (!stat.isDirectory()) throw Object.assign(new Error(`command cwd is not a directory: ${cwd}`), { code: 'CWD_NOT_DIRECTORY' });
    } catch (error) {
      resolvePromise({ error });
      return;
    }
    const asString = typeof check.command === 'string';
    const command = asString ? check.command : check.command[0];
    const args = asString ? [] : check.command.slice(1);
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        shell: asString,
        windowsHide: true,
        detached: process.platform !== 'win32',
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      resolvePromise({ error });
      return;
    }

    let stdout = '';
    let stderr = '';
    const stdoutHash = createHash('sha256');
    const stderrHash = createHash('sha256');
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;
    let spawnError = null;
    let settled = false;
    let killTimer = null;
    const started = Date.now();

    const append = (current, chunk, truncated) => {
      if (current.length >= MAX_COMMAND_OUTPUT) return [current, true];
      const text = chunk.toString('utf8');
      const remaining = MAX_COMMAND_OUTPUT - current.length;
      return [current + text.slice(0, remaining), truncated || text.length > remaining];
    };
    const finish = (exitCode, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolvePromise({
        exitCode,
        signal: signal || null,
        timedOut,
        stdout,
        stderr,
        stdoutSha256: stdoutHash.digest('hex'),
        stderrSha256: stderrHash.digest('hex'),
        stdoutBytes,
        stderrBytes,
        stdoutTruncated,
        stderrTruncated,
        durationMs: Date.now() - started,
        ...(spawnError ? { error: spawnError } : {}),
      });
    };
    const timeoutMs = Number.isInteger(check.timeoutMs) ? check.timeoutMs : DEFAULT_COMMAND_TIMEOUT_MS;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32') {
          if (child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        } else if (child.pid) {
          process.kill(-child.pid, 'SIGKILL');
        }
      } catch { /* fall through to child.kill */ }
      try { child.kill('SIGKILL'); } catch { /* already exited */ }
      killTimer = setTimeout(() => finish(null, 'SIGKILL'), 3000);
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      stdoutHash.update(chunk);
      [stdout, stdoutTruncated] = append(stdout, chunk, stdoutTruncated);
    });
    child.stderr?.on('data', (chunk) => {
      stderrBytes += chunk.length;
      stderrHash.update(chunk);
      [stderr, stderrTruncated] = append(stderr, chunk, stderrTruncated);
    });
    child.on('error', (error) => {
      spawnError = String(error?.message || error);
      finish(null, null);
    });
    child.on('close', (code, signal) => finish(code, signal));
  });
}

async function executeCheckEntry(check, context, plan) {
  const base = {
    id: check.id,
    kind: check.kind,
    required: check.required !== false,
    ...(check.description !== undefined ? { description: check.description } : {}),
  };
  const started = Date.now();
  const quick = (fields) => ({ ...base, ...fields, durationMs: Date.now() - started });

  if (check.kind === 'command' && !context.allowCommands) {
    return quick({
      status: 'blocked',
      error: 'COMMAND_NOT_ALLOWED',
      message: 'command checks require allowCommands: true at run time',
      assertions: [],
    });
  }
  if (check.kind === 'custom') {
    const handler = context.handlers?.[check.handler];
    if (typeof handler !== 'function') {
      return quick({
        status: 'blocked',
        error: 'HANDLER_NOT_FOUND',
        message: `no handler registered for "${check.handler}"`,
        assertions: [],
      });
    }
  }

  let value;
  let executionError = null;
  let blocked = false;
  try {
    if (check.kind === 'check') {
      base.op = check.op;
      if (CHECK_OPS.includes(check.op)) value = runCheck(check.op, check.args || {});
      else if (VERIFY_OPS.includes(check.op)) value = await runVerify(check.op, check.args || {});
      else throw new Error(`unknown check op: ${check.op}`);
    } else if (check.kind === 'pnp-lfp') {
      value = runDatalog(check.args || {});
    } else if (check.kind === 'pnp-circuit') {
      if (check.args?.action !== undefined) base.action = check.args.action;
      value = executeCircuit(check.args || {});
    } else if (check.kind === 'command') {
      value = await runCommand(check, context);
      if (value.error) {
        executionError = value.error;
        base.error = value.error?.code === 'VERIFY_PATH_OUTSIDE_ROOT' ? 'PATH_OUTSIDE_ROOT' : 'COMMAND_FAILED';
        base.message = String(value.error?.message || value.error);
        blocked = value.error?.code === 'VERIFY_PATH_OUTSIDE_ROOT';
        delete value.error;
      }
    } else if (check.kind === 'custom') {
      value = await context.handlers[check.handler](check.args || {}, {
        plan,
        check,
        cwd: context.cwd,
        root: context.root,
      });
    } else {
      throw new Error(`unsupported check kind: ${check.kind}`);
    }
  } catch (error) {
    executionError = error;
    base.error = error?.code === 'VERIFY_PATH_OUTSIDE_ROOT' ? 'PATH_OUTSIDE_ROOT' : 'CHECK_EXECUTION_FAILED';
    base.message = String(error?.message || error);
    blocked = error?.code === 'VERIFY_PATH_OUTSIDE_ROOT';
  }

  if (blocked) {
    return quick({ ...base, status: 'blocked', assertions: [] });
  }
  const assertions = check.expect || (check.kind === 'command' ? DEFAULT_COMMAND_EXPECT : []);
  const evaluated = evaluateAssertions(value, assertions);
  const result = quick({
    ...base,
    status: evaluated.passed && !executionError ? 'passed' : 'failed',
    assertions: evaluated.results,
    ...(value !== undefined ? { value } : {}),
  });
  if (executionError) {
    result.error = base.error || 'CHECK_EXECUTION_FAILED';
    result.message = base.message || String(executionError?.message || executionError);
  } else if (!evaluated.passed) {
    result.error = 'ASSERTION_FAILED';
    result.message = 'one or more declared assertions did not hold';
  }
  return result;
}

function summarize(items) {
  const required = items.filter((item) => item.required !== false);
  const count = (list, status) => list.filter((item) => item.status === status).length;
  return {
    total: items.length,
    required: required.length,
    passed: count(items, 'passed'),
    failed: count(items, 'failed'),
    blocked: count(items, 'blocked'),
    requiredPassed: count(required, 'passed'),
    requiredFailed: count(required, 'failed'),
    requiredBlocked: count(required, 'blocked'),
  };
}

export async function runVerificationPlan(plan, options = {}) {
  const validation = validateVerificationPlan(plan);
  if (!validation.ok) throw new VerificationPlanError(validation.errors);
  const context = prepareContext(options);
  const startedAt = new Date();
  const started = startedAt.getTime();

  const checks = [];
  for (const check of plan.checks) checks.push(await executeCheckEntry(check, context, plan));
  const evidence = Array.isArray(plan.evidence)
    ? plan.evidence.map((entry) => inspectEvidence(entry, context))
    : [];
  const reviews = Array.isArray(plan.reviews) ? plan.reviews.map(evaluateReview) : [];
  const byId = new Map(checks.map((check) => [check.id, check]));
  const criteria = Array.isArray(plan.criteria)
    ? plan.criteria.map((criterion) => evaluateCriterion(criterion, byId))
    : [];

  const warnings = validation.warnings.filter((warning) => !(context.allowCommands && warning.includes('command checks')));
  for (const [kind, items] of [['check', checks], ['criterion', criteria], ['evidence', evidence], ['review', reviews]]) {
    for (const item of items) {
      if (item.required === false && item.status !== 'passed') warnings.push(`optional ${kind} "${item.id}" is ${item.status}`);
    }
  }
  if (context.allowCommands && checks.some((check) => check.kind === 'command')) {
    warnings.push('command checks ran with the current OS user and no sandbox');
  }

  const requiredProblems = [];
  for (const [kind, items] of [['check', checks], ['criterion', criteria], ['evidence', evidence], ['review', reviews]]) {
    for (const item of items) {
      if (item.required !== false && item.status !== 'passed') requiredProblems.push({ kind, id: item.id, status: item.status });
    }
  }
  const status = requiredProblems.some((item) => item.status === 'failed')
    ? 'failed'
    : requiredProblems.some((item) => item.status === 'blocked')
      ? 'blocked'
      : 'passed';
  const finishedAt = new Date();

  return {
    tool: 'weiyang_verify',
    version: 1,
    methodology: ['frame', 'evidence', 'test', 'council', 'audit'],
    planHash: sha256(stableStringify(plan)),
    plan: {
      name: plan.name,
      claim: plan.claim,
      ...(plan.scope !== undefined ? { scope: plan.scope } : {}),
    },
    status,
    ok: status === 'passed',
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - started,
    cwd: context.cwd,
    ...(context.root ? { root: context.root } : {}),
    allowCommands: context.allowCommands,
    summary: {
      checks: summarize(checks),
      criteria: summarize(criteria),
      evidence: summarize(evidence),
      reviews: summarize(reviews),
    },
    checks,
    criteria,
    evidence,
    reviews,
    warnings,
    note: 'passed means every required check, evidence hash, review, and criterion declared by this plan passed under the given inputs. It does not prove the claim beyond these gates, verify reviewer independence, or make command/code execution safe; reviews are self-reported labels and commands run with the current OS user and no sandbox.',
  };
}
