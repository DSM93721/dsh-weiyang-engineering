#!/usr/bin/env node
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  VERIFY_EXIT_CODES,
  VERIFY_PLAN_MAX_BYTES,
  exampleVerificationPlan,
  runVerificationPlan,
  validateVerificationPlan,
} from '../lib/verify/index.js';

const HELP = `weiyang-verify — executable Weiyang verification plans

Usage:
  weiyang-verify run <plan.json|-> [--cwd DIR] [--root DIR] [--allow-commands] [--out report.json]
  weiyang-verify validate <plan.json|->
  weiyang-verify example [--out plan.json]
  weiyang-verify help

Options:
  --cwd DIR           Working directory for relative evidence paths and commands
                      (default: process.cwd(), or --root when --root is given)
  --root DIR          Restrict evidence paths and command cwd to this directory
  --allow-commands    Explicitly permit command checks (current OS user, no sandbox)
  --out FILE          Write the report or example JSON to FILE
  --compact           Print compact JSON instead of pretty JSON
  --help, -h          Show this help

Exit codes:
  0 passed   1 failed   2 blocked   3 invalid plan / usage / runtime error

Plan shape: {version:1, name, claim, scope?, evidence?, checks[], criteria?, reviews?}
Call weiyang_verify{op:"map"} or read docs/FEATURES.md for fields and boundaries.
`;

function parseArgs(argv) {
  const options = { allowCommands: false, pretty: true };
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--allow-commands') options.allowCommands = true;
    else if (arg === '--compact') options.pretty = false;
    else if (arg === '--cwd' || arg === '--root' || arg === '--out') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} requires a value`);
      options[arg.slice(2)] = value;
      index += 1;
    } else if (arg.startsWith('--')) {
      throw new Error(`unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { options, positional };
}

function loadPlan(spec) {
  let text;
  if (spec === '-') {
    text = readFileSync(0, 'utf8');
  } else {
    const file = resolve(spec);
    const stat = statSync(file);
    if (stat.size > VERIFY_PLAN_MAX_BYTES) throw new Error(`plan exceeds ${VERIFY_PLAN_MAX_BYTES} bytes: ${file}`);
    text = readFileSync(file, 'utf8');
  }
  if (Buffer.byteLength(text, 'utf8') > VERIFY_PLAN_MAX_BYTES) throw new Error(`plan exceeds ${VERIFY_PLAN_MAX_BYTES} bytes`);
  return JSON.parse(text);
}

function printJson(value, pretty) {
  process.stdout.write(`${JSON.stringify(value, null, pretty ? 2 : 0)}\n`);
}

function writeJson(file, value, pretty) {
  writeFileSync(resolve(file), `${JSON.stringify(value, null, pretty ? 2 : 0)}\n`, 'utf8');
}

async function main() {
  const { options, positional } = parseArgs(process.argv.slice(2));
  if (options.help || positional.length === 0) {
    process.stdout.write(HELP);
    return 0;
  }
  const command = positional[0];
  if (command === 'help') {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === 'example') {
    if (positional.length > 1) throw new Error('example accepts no positional arguments');
    const plan = exampleVerificationPlan();
    if (options.out) writeJson(options.out, plan, options.pretty);
    printJson(plan, options.pretty);
    return 0;
  }
  if (command === 'validate') {
    if (positional.length !== 2) throw new Error('validate requires exactly one plan file (or -)');
    const result = validateVerificationPlan(loadPlan(positional[1]));
    printJson(result, options.pretty);
    return result.ok ? 0 : VERIFY_EXIT_CODES.invalid;
  }
  if (command === 'run') {
    if (positional.length !== 2) throw new Error('run requires exactly one plan file (or -)');
    const plan = loadPlan(positional[1]);
    const validation = validateVerificationPlan(plan);
    if (!validation.ok) {
      printJson({ ok: false, error: 'WEIYANG_VERIFY_INVALID_PLAN', errors: validation.errors, warnings: validation.warnings }, options.pretty);
      return VERIFY_EXIT_CODES.invalid;
    }
    const report = await runVerificationPlan(plan, {
      cwd: options.cwd || options.root,
      root: options.root,
      allowCommands: options.allowCommands,
    });
    if (options.out) writeJson(options.out, report, options.pretty);
    printJson(report, options.pretty);
    return VERIFY_EXIT_CODES[report.status] ?? VERIFY_EXIT_CODES.invalid;
  }
  throw new Error(`unknown command: ${command}`);
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: 'WEIYANG_VERIFY_FAILED', message: String(error?.message || error) }));
  process.exitCode = VERIFY_EXIT_CODES.invalid;
}
