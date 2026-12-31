// Lightweight project gates for coding loops: discover package scripts or
// common toolchain conventions, then run selected commands in one call and
// return only compact PASS/FAIL evidence. Discovery never executes commands.
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runCommand } from './runner.js';

export const DEFAULT_GATE_TIMEOUT_MS = 120_000;
const NODE_SCRIPT_ORDER = ['test', 'lint', 'typecheck', 'type-check', 'build'];
const SAFE_SCRIPT_NAME = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/;
const MAX_TEXT_BYTES = 512 * 1024;

function fileExists(path) {
  try {
    const stat = lstatSync(path);
    return stat.isFile() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

function readText(path) {
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_TEXT_BYTES) return null;
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function detectPackageManager(baseCwd, pkg) {
  const declared = typeof pkg.packageManager === 'string' ? pkg.packageManager.split('@')[0] : '';
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(declared)) return declared;
  if (fileExists(join(baseCwd, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fileExists(join(baseCwd, 'yarn.lock'))) return 'yarn';
  if (fileExists(join(baseCwd, 'bun.lockb')) || fileExists(join(baseCwd, 'bun.lock'))) return 'bun';
  return 'npm';
}

function packageCommand(pm, script) {
  const suffix = pm === 'bun' ? '' : ' --silent';
  return `${pm} run ${script}${suffix}`;
}

function discoverNode(baseCwd, pkgText) {
  let pkg;
  try {
    pkg = JSON.parse(pkgText);
  } catch {
    return { error: 'package.json is not valid JSON' };
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return { error: 'package.json must be an object' };
  const pm = detectPackageManager(baseCwd, pkg);
  const scripts = pkg.scripts && typeof pkg.scripts === 'object' && !Array.isArray(pkg.scripts) ? pkg.scripts : {};
  const checks = NODE_SCRIPT_ORDER
    .filter((id) => Object.hasOwn(scripts, id) && typeof scripts[id] === 'string' && SAFE_SCRIPT_NAME.test(id))
    .map((id) => ({ id, command: packageCommand(pm, id), source: `package.json scripts.${id}` }));
  const suggested = checks.some((item) => item.id === 'test')
    ? ['test']
    : checks.length > 0 ? [checks[0].id] : [];
  return { project: 'node', packageManager: pm, checks, suggested };
}

function containsPytest(baseCwd) {
  if (fileExists(join(baseCwd, 'pytest.ini'))) return true;
  for (const name of ['pyproject.toml', 'setup.cfg']) {
    const text = readText(join(baseCwd, name));
    if (text && /(^|\n)\s*(?:\[tool\.pytest|pytest|\[tool:pytest)/.test(text)) return true;
  }
  return false;
}

export function discoverProjectChecks(baseCwd) {
  const pkgText = readText(join(baseCwd, 'package.json'));
  if (pkgText !== null) {
    const node = discoverNode(baseCwd, pkgText);
    if (node.error) return node;
    return {
      ...node,
      notes: node.checks.length > 0
        ? ['Node scripts discovered; only safe script names are exposed.']
        : ['package.json found, but no test/lint/typecheck/build scripts.'],
    };
  }
  if (containsPytest(baseCwd)) {
    return {
      project: 'python',
      checks: [{ id: 'test', command: 'python -m pytest -q', source: 'pytest configuration' }],
      suggested: ['test'],
      notes: ['Python command uses "python"; activate the intended environment first.'],
    };
  }
  if (fileExists(join(baseCwd, 'go.mod'))) {
    return {
      project: 'go',
      checks: [{ id: 'test', command: 'go test ./...', source: 'go.mod' }],
      suggested: ['test'],
      notes: [],
    };
  }
  if (fileExists(join(baseCwd, 'Cargo.toml'))) {
    return {
      project: 'rust',
      checks: [{ id: 'test', command: 'cargo test --quiet', source: 'Cargo.toml' }],
      suggested: ['test'],
      notes: [],
    };
  }
  return {
    project: 'unknown',
    checks: [],
    suggested: [],
    notes: ['No supported project marker found (package.json, pytest, go.mod, Cargo.toml).'],
  };
}

export function renderProjectDiscovery(discovery) {
  const lines = [`project=${discovery.project}${discovery.packageManager ? ` pm=${discovery.packageManager}` : ''}`];
  lines.push(`suggested=${discovery.suggested?.length ? discovery.suggested.join(',') : 'none'}`);
  for (const check of discovery.checks) lines.push(`${check.id}: ${check.command}`);
  if (discovery.checks.length === 0) lines.push('checks=0');
  if (discovery.notes?.length) lines.push(`notes=${discovery.notes.join('; ')}`);
  lines.push('note=discover only; gate needs allowCommands=true');
  return lines.join('\n');
}

function oneLine(text, maxChars = 480) {
  const clean = String(text || '')
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/\s+/g, ' ')
    .replace(/"/g, "'")
    .trim();
  return clean.length > maxChars ? `…${clean.slice(-maxChars)}` : clean;
}

function tailFor(execution) {
  const raw = [execution.stderr, execution.stdout].filter((part) => part && part.trim()).join('\n');
  const lines = raw.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return oneLine(lines.slice(-6).join(' | '));
}

function gateResult({ status, results, planned, error, message, durationMs = 0 }) {
  const passed = results.filter((item) => item.ok).length;
  return {
    ok: status === 'passed',
    status,
    ...(error ? { error } : {}),
    ...(message ? { message } : {}),
    ...(planned ? { planned } : {}),
    passed,
    total: results.length,
    durationMs,
    results,
    note: 'passed means every listed command exited 0 before its timeout. It does not prove correctness, safety, or that the tests are adequate; commands run as the current OS user with no sandbox.',
  };
}

export function renderProjectGate(gate) {
  if (gate.status === 'blocked') {
    return `gate=blocked error=${gate.error}${gate.planned?.length ? ` planned=${gate.planned.map((item) => item.id).join(',')}` : ''} note=${oneLine(gate.message || 'not executed')}`;
  }
  const lines = [`gate=${gate.status} ok=${gate.passed}/${gate.total} durMs=${gate.durationMs}`];
  for (const result of gate.results) {
    let line = `${result.id} exit=${result.exitCode ?? 'null'} durMs=${result.durationMs}${result.timedOut ? ' timeout=true' : ''}`;
    if (result.error) line += ` error="${oneLine(result.error)}"`;
    if (result.tail) line += ` tail="${result.tail}"`;
    lines.push(line);
  }
  lines.push('note=exit 0 only; current OS user; no sandbox');
  return lines.join('\n');
}

export async function runProjectGate({
  baseCwd,
  discovery,
  checks,
  commands,
  allowCommands,
  timeoutMs = DEFAULT_GATE_TIMEOUT_MS,
}) {
  const available = new Map(discovery.checks.map((item) => [item.id, item]));
  const selected = [];
  for (const id of checks || []) {
    const item = available.get(id);
    if (!item) {
      return gateResult({
        status: 'blocked',
        results: [],
        error: 'WEIYANG_GATE_UNKNOWN_CHECK',
        message: `unknown check id: ${id}; available: ${[...available.keys()].join(', ') || 'none'}`,
      });
    }
    selected.push({ ...item, kind: 'check' });
  }
  for (const [index, command] of (commands || []).entries()) {
    selected.push({ id: `cmd${index + 1}`, kind: 'command', command, source: 'explicit command' });
  }
  if (!checks && !commands) {
    for (const id of discovery.suggested || []) {
      const item = available.get(id);
      if (item) selected.push({ ...item, kind: 'check' });
    }
  }
  const planned = selected.map((item) => ({ id: item.id, kind: item.kind, command: item.command }));
  if (selected.length === 0) {
    return gateResult({
      status: 'blocked',
      results: [],
      error: 'WEIYANG_GATE_NO_CHECKS',
      message: 'no discovered or explicit checks were selected',
    });
  }
  if (allowCommands !== true) {
    return gateResult({
      status: 'blocked',
      results: [],
      planned,
      error: 'WEIYANG_GATE_BLOCKED',
      message: 'gate requires allowCommands: true; commands were not executed',
    });
  }

  const started = Date.now();
  const results = [];
  for (const item of selected) {
    const execution = await runCommand(
      { command: item.command, timeoutMs },
      { cwd: baseCwd, root: null },
    );
    const ok = !execution.error && !execution.timedOut && execution.exitCode === 0;
    const result = {
      id: item.id,
      kind: item.kind,
      command: item.command,
      exitCode: execution.exitCode,
      timedOut: execution.timedOut === true,
      ok,
      durationMs: execution.durationMs || 0,
      ...(execution.error ? { error: String(execution.error) } : {}),
    };
    if (!ok) {
      const tail = tailFor(execution);
      if (tail) result.tail = tail;
    }
    results.push(result);
  }
  const gate = gateResult({
    status: results.every((item) => item.ok) ? 'passed' : 'failed',
    results,
    durationMs: Date.now() - started,
  });
  gate.planned = planned;
  gate.commandsExecuted = true;
  return gate;
}
