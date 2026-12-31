import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exampleVerificationPlan, validateVerificationPlan } from '../../lib/verify/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CLI = join(ROOT, 'bin', 'weiyang-verify.js');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    ...options,
  });
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'dsh-weiyang-verify-cli-'));
}

test('CLI example, validate, and run return machine-readable output and exit codes', () => {
  const dir = tempDir();
  try {
    const example = runCli(['example']);
    assert.equal(example.status, 0, example.stderr);
    const plan = JSON.parse(example.stdout);
    assert.equal(validateVerificationPlan(plan).ok, true);
    const planFile = join(dir, 'plan.json');
    const reportFile = join(dir, 'report.json');
    writeFileSync(planFile, JSON.stringify(plan, null, 2), 'utf8');
    const validated = runCli(['validate', planFile]);
    assert.equal(validated.status, 0, validated.stderr);
    assert.equal(JSON.parse(validated.stdout).ok, true);
    const ran = runCli(['run', planFile, '--out', reportFile]);
    assert.equal(ran.status, 0, ran.stderr);
    const report = JSON.parse(ran.stdout);
    assert.equal(report.status, 'passed');
    assert.equal(report.summary.checks.passed, 4);
    assert.equal(existsSync(reportFile), true);
    assert.equal(JSON.parse(readFileSync(reportFile, 'utf8')).status, 'passed');
    const invalidFile = join(dir, 'invalid.json');
    writeFileSync(invalidFile, JSON.stringify({ version: 1, name: 'x', claim: 'x', checks: [] }), 'utf8');
    const invalid = runCli(['validate', invalidFile]);
    assert.equal(invalid.status, 3);
    assert.equal(JSON.parse(invalid.stdout).ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI command checks require --allow-commands and report blocked as exit 2', () => {
  const dir = tempDir();
  try {
    const plan = {
      version: 1,
      name: 'cli-command',
      claim: 'command gate',
      checks: [{
        id: 'echo',
        kind: 'command',
        command: [process.execPath, '-e', 'process.stdout.write("cli-verified")'],
        expect: [{ path: 'stdout', contains: 'cli-verified' }, { path: 'exitCode', equals: 0 }],
      }],
    };
    const planFile = join(dir, 'command.json');
    writeFileSync(planFile, JSON.stringify(plan), 'utf8');
    const blocked = runCli(['run', planFile]);
    assert.equal(blocked.status, 2, blocked.stderr);
    assert.equal(JSON.parse(blocked.stdout).status, 'blocked');
    const allowed = runCli(['run', planFile, '--allow-commands']);
    assert.equal(allowed.status, 0, allowed.stderr);
    const report = JSON.parse(allowed.stdout);
    assert.equal(report.status, 'passed');
    assert.match(report.checks[0].value.stdout, /cli-verified/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI accepts a plan on stdin and rejects malformed JSON', () => {
  const plan = exampleVerificationPlan();
  const piped = runCli(['run', '-'], { input: JSON.stringify(plan) });
  assert.equal(piped.status, 0, piped.stderr);
  assert.equal(JSON.parse(piped.stdout).status, 'passed');
  const malformed = runCli(['validate', '-'], { input: '{not json' });
  assert.equal(malformed.status, 3);
  assert.match(malformed.stderr, /WEIYANG_VERIFY_FAILED/);
});
