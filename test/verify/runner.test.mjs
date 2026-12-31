import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VerificationPlanError,
  evaluateAssertions,
  exampleVerificationPlan,
  parseValuePath,
  runVerificationPlan,
  validateVerificationPlan,
} from '../../lib/verify/index.js';

function workspace() {
  return mkdtempSync(join(tmpdir(), 'dsh-weiyang-verify-test-'));
}

function basePlan(overrides = {}) {
  return {
    version: 1,
    name: 'test-plan',
    claim: 'test claim',
    checks: [
      {
        id: 'sum',
        kind: 'check',
        op: 'math:eval',
        args: { expr: '2+2' },
        expect: [{ path: 'value', equals: '4' }],
      },
    ],
    ...overrides,
  };
}

test('documented example plan matches the bundled example and validates', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const onDisk = JSON.parse(readFileSync(join(here, '..', '..', 'docs', 'examples', 'verify-plan.json'), 'utf8'));
  assert.deepEqual(onDisk, exampleVerificationPlan());
  assert.equal(validateVerificationPlan(onDisk).ok, true);
  const reproOnDisk = JSON.parse(readFileSync(join(here, '..', '..', 'docs', 'examples', 'verify-plan-numeric-repro.json'), 'utf8'));
  assert.deepEqual(reproOnDisk, exampleVerificationPlan('numeric-repro'));
  assert.equal(validateVerificationPlan(reproOnDisk).ok, true);
});

test('numeric-repro example validates, is blocked without permission, and pins stdout bytes', async () => {
  const plan = exampleVerificationPlan('numeric-repro');
  const validation = validateVerificationPlan(plan);
  assert.equal(validation.ok, true, validation.errors.join('; '));
  const blocked = await runVerificationPlan(plan, { cwd: process.cwd() });
  assert.equal(blocked.status, 'blocked');
  const report = await runVerificationPlan(plan, { cwd: process.cwd(), allowCommands: true });
  assert.equal(report.status, 'passed', JSON.stringify(report.checks[0].assertions));
  const value = report.checks[0].value;
  assert.equal(value.stdout, 'ALL PASSED=14 FAILED=0\n');
  assert.match(value.stdoutSha256, /^[0-9a-f]{64}$/);
  assert.equal(value.stdoutBytes, Buffer.byteLength(value.stdout, 'utf8'));
  const tampered = structuredClone(plan);
  const digest = tampered.checks[0].expect.find((item) => item.path === 'stdoutSha256');
  digest.equals = '0'.repeat(64);
  const failed = await runVerificationPlan(tampered, { cwd: process.cwd(), allowCommands: true });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.checks[0].error, 'ASSERTION_FAILED');
});

test('stdoutSha256 hashes the full stream even when captured stdout is truncated', async () => {
  const bytes = 'x'.repeat(20000);
  const plan = basePlan({
    checks: [{
      id: 'big',
      kind: 'command',
      command: [process.execPath, '-e', 'process.stdout.write("x".repeat(20000))'],
      expect: [
        { path: 'exitCode', equals: 0 },
        { path: 'stdoutTruncated', equals: true },
        { path: 'stdoutBytes', equals: 20000 },
        { path: 'stdoutSha256', equals: createHash('sha256').update(bytes).digest('hex') },
      ],
    }],
  });
  const report = await runVerificationPlan(plan, { cwd: process.cwd(), allowCommands: true });
  assert.equal(report.status, 'passed', JSON.stringify(report.checks[0].assertions));
  assert.equal(report.checks[0].value.stdout.length, 16384);
  assert.equal(report.checks[0].value.stderrBytes, 0);
});

test('bundled example plan validates and passes through all four gates', async () => {
  const plan = exampleVerificationPlan();
  const validation = validateVerificationPlan(plan);
  assert.equal(validation.ok, true, validation.errors.join('; '));
  const report = await runVerificationPlan(plan, { cwd: process.cwd() });
  assert.equal(report.status, 'passed');
  assert.equal(report.ok, true);
  assert.equal(report.summary.checks.passed, 4);
  assert.equal(report.summary.criteria.passed, 4);
  assert.equal(report.summary.evidence.passed, 1);
  assert.equal(report.summary.reviews.passed, 1);
  assert.match(report.planHash, /^[0-9a-f]{64}$/);
  assert.deepEqual(report.methodology, ['frame', 'evidence', 'test', 'council', 'audit']);
});

test('assertion language supports paths, operators, and missing-path failure', () => {
  const value = { a: { b: 3, text: 'hello world' }, arr: [1, 2, 3], nul: null, bool: true, nested: { 'a.b': 7 } };
  assert.deepEqual(parseValuePath('$.a.b'), ['a', 'b']);
  assert.deepEqual(parseValuePath('arr[1]'), ['arr', '1']);
  assert.deepEqual(parseValuePath('["nested"]. ["a.b"]'.replace(' ', '')), ['nested', 'a.b']);
  const pass = evaluateAssertions(value, [
    { path: 'a.b', equals: 3 },
    { path: 'a.text', contains: 'world' },
    { path: 'a.text', matches: '^hello' },
    { path: 'arr', length: { gte: 2, lte: 3 } },
    { path: 'arr', in: [[1, 2, 3]] },
    { path: 'nul', type: 'null' },
    { path: 'bool', truthy: true },
    { path: 'missing', exists: false },
  ]);
  assert.equal(pass.passed, true, JSON.stringify(pass.results));
  const fail = evaluateAssertions(value, [
    { path: 'missing', equals: 1 },
    { path: 'a.b', gte: 4 },
    { path: 'a.text', matches: '^world' },
  ]);
  assert.equal(fail.passed, false);
  assert.equal(fail.results.every((entry) => entry.passed === false), true);
});

test('assertion failures make a required check and its criterion fail', async () => {
  const plan = basePlan({
    criteria: [{ id: 'sum-criterion', statement: 'sum is right', checks: ['sum'] }],
  });
  plan.checks[0].expect = [{ path: 'value', equals: '5' }];
  const report = await runVerificationPlan(plan, { cwd: process.cwd() });
  assert.equal(report.status, 'failed');
  assert.equal(report.checks[0].status, 'failed');
  assert.equal(report.checks[0].error, 'ASSERTION_FAILED');
  assert.equal(report.criteria[0].status, 'failed');
  assert.equal(report.summary.checks.requiredFailed, 1);
  assert.equal(report.summary.criteria.requiredFailed, 1);
});

test('invalid plans are rejected before execution', async () => {
  const bad = basePlan({ extra: true });
  assert.equal(validateVerificationPlan(bad).ok, false);
  await assert.rejects(() => runVerificationPlan(bad, { cwd: process.cwd() }), (error) => {
    assert.equal(error.code, 'WEIYANG_VERIFY_INVALID_PLAN');
    assert.ok(error instanceof VerificationPlanError);
    return true;
  });
  const missingCriterionCheck = basePlan({
    criteria: [{ id: 'c', statement: 'x', checks: ['not-a-check'] }],
  });
  assert.equal(validateVerificationPlan(missingCriterionCheck).ok, false);
  const badRegex = basePlan();
  badRegex.checks[0].expect = [{ path: 'value', matches: '[' }];
  assert.equal(validateVerificationPlan(badRegex).ok, false);
  const nan = basePlan();
  nan.checks[0].args = { expr: NaN };
  assert.equal(validateVerificationPlan(nan).ok, false);
});

test('commands are blocked without explicit permission and pass when allowed', async () => {
  const plan = basePlan({
    checks: [
      {
        id: 'echo',
        kind: 'command',
        command: [process.execPath, '-e', 'process.stdout.write("verified")'],
        expect: [
          { path: 'exitCode', equals: 0 },
          { path: 'stdout', contains: 'verified' },
          { path: 'timedOut', equals: false },
        ],
      },
    ],
  });
  const blocked = await runVerificationPlan(plan, { cwd: process.cwd() });
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.checks[0].error, 'COMMAND_NOT_ALLOWED');
  const allowed = await runVerificationPlan(plan, { cwd: process.cwd(), allowCommands: true });
  assert.equal(allowed.status, 'passed');
  assert.match(allowed.checks[0].value.stdout, /verified/);
  assert.equal(allowed.allowCommands, true);
  assert.ok(allowed.warnings.some((item) => /current OS user/.test(item)));
});

test('nonzero command exits fail under the default command expectation', async () => {
  const plan = basePlan({
    checks: [
      {
        id: 'exit-2',
        kind: 'command',
        command: [process.execPath, '-e', 'process.exit(2)'],
      },
    ],
  });
  const report = await runVerificationPlan(plan, { cwd: process.cwd(), allowCommands: true });
  assert.equal(report.status, 'failed');
  assert.equal(report.checks[0].value.exitCode, 2);
  assert.equal(report.checks[0].error, 'ASSERTION_FAILED');
});

test('command timeout is reported explicitly and can be asserted', async () => {
  const plan = basePlan({
    checks: [
      {
        id: 'slow',
        kind: 'command',
        command: [process.execPath, '-e', 'setTimeout(() => {}, 5000)'],
        timeoutMs: 250,
        expect: [{ path: 'timedOut', equals: true }],
      },
    ],
  });
  const report = await runVerificationPlan(plan, { cwd: process.cwd(), allowCommands: true });
  assert.equal(report.status, 'passed');
  assert.equal(report.checks[0].value.timedOut, true);
  assert.equal(report.checks[0].value.signal, 'SIGKILL');
});

test('evidence checks verify hashes and root confinement', async () => {
  const dir = workspace();
  try {
    const file = join(dir, 'artifact.txt');
    const content = 'artifact bytes';
    writeFileSync(file, content, 'utf8');
    const digest = createHash('sha256').update(content).digest('hex');
    const plan = basePlan({
      evidence: [{ id: 'artifact', type: 'file', path: 'artifact.txt', sha256: digest }],
    });
    const passed = await runVerificationPlan(plan, { cwd: dir });
    assert.equal(passed.status, 'passed');
    assert.equal(passed.evidence[0].sha256, digest);
    const badHash = structuredClone(plan);
    badHash.evidence[0].sha256 = '0'.repeat(64);
    const failed = await runVerificationPlan(badHash, { cwd: dir });
    assert.equal(failed.status, 'failed');
    assert.equal(failed.evidence[0].error, 'EVIDENCE_SHA256_MISMATCH');
    const escape = basePlan({
      evidence: [{ id: 'outside', type: 'file', path: '../outside.txt' }],
    });
    const blocked = await runVerificationPlan(escape, { cwd: dir, root: dir });
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.evidence[0].error, 'PATH_OUTSIDE_ROOT');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('reviews and optional items encode formal approval gates without pretending to verify identity', async () => {
  const approved = basePlan({
    reviews: [{ id: 'r', reviewer: 'alice', decision: 'approve', statement: 'scope checked' }],
  });
  assert.equal((await runVerificationPlan(approved, { cwd: process.cwd() })).status, 'passed');
  const rejected = structuredClone(approved);
  rejected.reviews[0].decision = 'reject';
  const failed = await runVerificationPlan(rejected, { cwd: process.cwd() });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.reviews[0].status, 'failed');
  const abstained = structuredClone(approved);
  abstained.reviews[0].decision = 'abstain';
  const blocked = await runVerificationPlan(abstained, { cwd: process.cwd() });
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.reviews[0].status, 'blocked');
  const optional = basePlan({
    checks: [
      basePlan().checks[0],
      {
        id: 'optional-fail',
        kind: 'check',
        op: 'math:eval',
        args: { expr: '1+1' },
        expect: [{ path: 'value', equals: '3' }],
        required: false,
      },
    ],
  });
  const optionalReport = await runVerificationPlan(optional, { cwd: process.cwd() });
  assert.equal(optionalReport.status, 'passed');
  assert.equal(optionalReport.checks[1].status, 'failed');
  assert.ok(optionalReport.warnings.some((item) => /optional check/.test(item)));
});

test('custom handlers are available to Node API callers and missing handlers block', async () => {
  const plan = basePlan({
    checks: [
      {
        id: 'custom-double',
        kind: 'custom',
        handler: 'double',
        args: { value: 21 },
        expect: [{ path: 'value', equals: 42 }],
      },
    ],
  });
  const passed = await runVerificationPlan(plan, {
    cwd: process.cwd(),
    handlers: { double: ({ value }) => ({ value: value * 2 }) },
  });
  assert.equal(passed.status, 'passed');
  assert.equal(passed.checks[0].value.value, 42);
  const blocked = await runVerificationPlan(plan, { cwd: process.cwd() });
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.checks[0].error, 'HANDLER_NOT_FOUND');
});

test('plan input is not mutated and JSON plans cannot smuggle prototype keys', () => {
  const plan = basePlan();
  const before = JSON.stringify(plan);
  validateVerificationPlan(plan);
  assert.equal(JSON.stringify(plan), before);
  const reserved = JSON.parse('{"version":1,"name":"x","claim":"x","checks":[],"__proto__":{"polluted":true}}');
  assert.equal(validateVerificationPlan(reserved).ok, false);
  assert.equal({}.polluted, undefined);
});

test('pnp kinds reuse the existing finite labs', async () => {
  const plan = basePlan({
    checks: [
      {
        id: 'xor-dag',
        kind: 'pnp-circuit',
        args: { action: 'dag', n: 2, truthTable: '0110' },
        expect: [{ path: 'minDagGates', equals: 4 }, { path: 'ok', equals: true }],
      },
      {
        id: 'reach',
        kind: 'pnp-lfp',
        args: {
          domainSize: 3,
          facts: ['E(0,1)', 'E(1,2)'],
          rules: ['R(x,y) :- E(x,y)', 'R(x,z) :- R(x,y), E(y,z)'],
          query: 'R(0,2)',
        },
        expect: [{ path: 'queryResult.holds', equals: true }],
      },
    ],
  });
  const report = await runVerificationPlan(plan, { cwd: process.cwd() });
  assert.equal(report.status, 'passed');
  assert.equal(report.checks[0].value.minDagGates, 4);
  assert.equal(report.checks[1].value.queryResult.holds, true);
});
