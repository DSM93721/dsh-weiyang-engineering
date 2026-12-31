// DSH Host plugin for the P/NP experiment labs, integrated into Weiyang
// Engineering. The standalone pnp-lab, pnp-lfp-lab and pnp-circuit-lab tools
// keep their tool names, action fields and .pnp-lab/claims.json ledger path.
// Host row: tool-weiyang-pnp.
import { validateSchema } from '../validate.js';
import {
  LAB_ACTIONS,
  LAB_REVIEW_STATUSES,
  LAB_REVIEW_VERDICTS,
  LAB_RELATIONS,
  LAB_STATUSES,
  executeLab,
  isLabReadOnly,
} from './lab.js';
import { LFP_ACTIONS, executeLfp } from './lfp.js';
import { CIRCUIT_ACTIONS, executeCircuit } from './circuit.js';

export const name = 'tool-weiyang-pnp';
export const inject = ['tools', 'workingDirectory'];

const PNP_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    text: { type: 'string' },
    error: { type: 'string' },
    message: { type: 'string' },
    action: { type: 'string' },
  },
  required: ['ok', 'text'],
  additionalProperties: true,
};

const LAB_PARAMETERS = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: [...LAB_ACTIONS],
      description: 'claim_add | claim_update | claim_review | claim_link | claim_list | claim_report | barrier | status | help',
    },
    id: { type: 'string', minLength: 1, maxLength: 120, description: 'Claim id for claim_add/claim_update.' },
    statement: { type: 'string', minLength: 1, maxLength: 4000, description: 'Human-readable claim statement.' },
    status: {
      type: 'string',
      enum: [...LAB_STATUSES],
      description: 'proved | conditional | open | external | failed | note. Used by claim_add/claim_update/claim_list.',
    },
    notes: { type: 'string', maxLength: 8000, description: 'Optional notes attached to a claim.' },
    parts: {
      type: 'array',
      maxItems: 30,
      items: {
        type: 'object',
        properties: {
          statement: { type: 'string', minLength: 1, maxLength: 1000, description: 'Sub-claim statement.' },
          status: { type: 'string', enum: [...LAB_STATUSES], description: 'Sub-claim status.' },
          note: { type: 'string', maxLength: 400, description: 'Optional note.' },
        },
        required: ['statement', 'status'],
        additionalProperties: false,
      },
      description: 'Optional structured sub-claims, each with its own status (proved/conditional/open/...). Replaces the previous parts when given; [] clears.',
    },
    review: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: [...LAB_REVIEW_STATUSES], description: 'none | pending | partial | passed | failed.' },
        reviewer: { type: 'string', maxLength: 120, description: 'Self-reported reviewer name or agent id.' },
        date: { type: 'string', maxLength: 40, description: 'Optional date string.' },
        summary: { type: 'string', maxLength: 1000, description: 'Short verdict and scope.' },
        items: {
          type: 'array',
          maxItems: 30,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', minLength: 1, maxLength: 120 },
              verdict: { type: 'string', enum: [...LAB_REVIEW_VERDICTS] },
              note: { type: 'string', maxLength: 400 },
            },
            required: ['verdict'],
            additionalProperties: false,
          },
          description: 'Per-item review verdicts: pass | fail | na.',
        },
        corrections: {
          type: 'array',
          maxItems: 20,
          items: { type: 'string', minLength: 1, maxLength: 500 },
          description: 'Corrections applied after the review.',
        },
      },
      required: ['status'],
      additionalProperties: false,
      description: 'Structured review record (self-reported; not independent verification). status=passed plus status=proved lets the proved gate pass.',
    },
    scripts: {
      type: 'array',
      maxItems: 20,
      items: { type: 'string', maxLength: 300 },
      description: 'Paths to scripts/evidence for this claim (recorded only; not executed). Replaces previous scripts; [] clears.',
    },
    reviewStatus: {
      type: 'string',
      enum: [...LAB_REVIEW_STATUSES],
      description: 'claim_list filter: effective review status (absence counts as none).',
    },
    needsReview: { type: 'boolean', description: 'claim_list filter: only claims with pending/partial review or proved without a passed review/userApproved.' },
    userApproved: { type: 'boolean', description: 'Explicit user override for the proved gate. Recorded on the claim; self-reported.' },
    from: { type: 'string', minLength: 1, maxLength: 120, description: 'Source claim id for claim_link.' },
    to: { type: 'string', minLength: 1, maxLength: 120, description: 'Target claim id for claim_link.' },
    relation: {
      type: 'string',
      enum: [...LAB_RELATIONS],
      description: 'implies | equivalent | contradicts. Used by claim_link.',
    },
    assumption: { type: 'string', maxLength: 800, description: 'Optional condition under which the link holds.' },
    target: { type: 'string', minLength: 1, maxLength: 120, description: 'Target claim id for claim_report; defaults to P_ne_NP.' },
    relativizes: { type: 'boolean', description: 'Barrier checklist: argument relativizes.' },
    natural: { type: 'boolean', description: 'Barrier checklist: argument is a natural proof.' },
    algebrizes: { type: 'boolean', description: 'Barrier checklist: argument algebrizes.' },
    uses_blackbox: { type: 'boolean', description: 'Barrier checklist: argument uses only black-box access.' },
    uniform: { type: 'boolean', description: 'Barrier checklist: argument is uniform. Set false for non-uniform arguments.' },
    uses_order: { type: 'boolean', description: 'Barrier checklist: logic argument uses a built-in linear order.' },
    circuit_nonuniform: { type: 'boolean', description: 'Barrier checklist: result is only a non-uniform circuit lower bound.' },
  },
  required: ['action'],
  additionalProperties: false,
};

const LFP_PARAMETERS = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: [...LFP_ACTIONS], description: 'run | examples | help' },
    domainSize: { type: 'integer', minimum: 1, maximum: 30, description: 'Integer domain 0..domainSize-1 (1..30). Defaults to 4.' },
    facts: {
      type: 'array',
      maxItems: 200,
      items: { type: 'string', maxLength: 4000 },
      description: 'EDB facts such as E(0,1). Terms must be integer constants.',
    },
    rules: {
      type: 'array',
      maxItems: 200,
      items: { type: 'string', maxLength: 4000 },
      description: 'Positive Datalog rules such as R(x,z) :- R(x,y), E(y,z). No negation.',
    },
    query: { type: 'string', maxLength: 4000, description: 'Optional relation name (e.g. R) or ground atom (e.g. R(0,3)).' },
    maxIterations: { type: 'integer', minimum: 1, maximum: 10000, description: 'Positive integer up to 10000; defaults to 1000.' },
  },
  required: ['action'],
  additionalProperties: false,
};

const CIRCUIT_PARAMETERS = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: [...CIRCUIT_ACTIONS],
      description: 'synth | dag | anf | stats | permanent | examples | help',
    },
    n: { type: 'integer', minimum: 1, maximum: 8, description: 'Number of Boolean variables (synth: 1..3; dag: 1..2; anf: 1..8).' },
    truthTable: {
      type: 'string',
      maxLength: 256,
      description: 'Truth table bits in input-index order 0..2^n-1; x1 is the most significant index bit.',
    },
    maxGates: { type: 'integer', minimum: 1, maximum: 20, description: 'Maximum NAND gates for synth/stats (1..20; default 20).' },
    matrix: {
      type: 'array',
      minItems: 1,
      maxItems: 6,
      items: {
        type: 'array',
        minItems: 1,
        maxItems: 6,
        items: { type: 'number', minimum: -1000, maximum: 1000 },
      },
      description: 'Square integer matrix for permanent; size 1..6.',
    },
  },
  required: ['action'],
  additionalProperties: false,
};

const LAB_DESCRIPTION = [
  'Local P vs NP research ledger (P/NP Lab in Weiyang Shishen). Stores claims and implications in .pnp-lab/claims.json and reports paths to a target claim.',
  'Actions: claim_add, claim_update, claim_review, claim_link, claim_list, claim_report, barrier, status, help. Claims may carry structured parts (each with its own status), a review record, and script paths.',
  'Gate: status=proved requires review.status=passed (recorded with claim_review) or userApproved:true; otherwise the write is refused with PNP_REVIEW_REQUIRED. Reviews and userApproved are self-reported labels, not independent verification.',
  'A path is a record of stated implications, not a proof; barrier is a checklist, not a proof verifier.',
].join('\n');

const LFP_DESCRIPTION = [
  'Small finite-model lab for positive Datalog, a monotone least-fixed-point fragment (P/NP LFP Lab in Weiyang Shishen).',
  'Evaluates facts and rules over a finite domain and returns the least fixed point. Not full FO(LFP): no negation/counting/order, and it does not prove lower bounds.',
].join('\n');

const CIRCUIT_DESCRIPTION = [
  'Small Boolean/arithmetic circuit lab (P/NP Circuit Lab in Weiyang Shishen): exact minimum NAND-formula size (a tree; no DAG sharing) for n<=3 Boolean functions, exact NAND-DAG synthesis for n<=2, algebraic normal form for n<=8, and permanent/determinant of small integer matrices.',
  'It explores small instances; it does not prove asymptotic lower bounds.',
].join('\n');

function normalizeInput(args) {
  return args && typeof args === 'object' && !Array.isArray(args) ? args : {};
}

function toToolResult(payload) {
  const text = typeof payload?.text === 'string' ? payload.text : JSON.stringify(payload, null, 2);
  return { ...payload, text };
}

function validationFailure(tool, errors) {
  return toToolResult({
    ok: false,
    error: 'PNP_INVALID_INPUT',
    message: `${tool} 未执行：输入不合规。`,
    details: errors,
  });
}

function render(_args, value) {
  return [{ type: 'text', text: typeof value?.text === 'string' ? value.text : JSON.stringify(value, null, 2) }];
}

function makeWorkspaceResolver(capturedWorkingDirectory) {
  return function workspaceOf(exec) {
    const session = exec?.agent?.session;
    if (capturedWorkingDirectory && typeof capturedWorkingDirectory.get === 'function' && session) {
      try {
        const current = capturedWorkingDirectory.get(session);
        if (typeof current === 'string' && current.trim()) return current.trim();
      } catch {
        // Fall through to the session header.
      }
    }
    const cwd = session?.header?.cwd;
    if (typeof cwd === 'string' && cwd.trim()) return cwd.trim();
    if (typeof capturedWorkingDirectory === 'string' && capturedWorkingDirectory.trim()) return capturedWorkingDirectory.trim();
    return null;
  };
}

async function executeLabTool(rawArgs, exec, workspaceOf) {
  const raw = normalizeInput(rawArgs);
  const errors = validateSchema(LAB_PARAMETERS, raw, 'args');
  if (errors.length) return validationFailure('pnp_lab', errors);
  return toToolResult(await executeLab(raw, workspaceOf(exec)));
}

async function executeLfpTool(rawArgs) {
  const raw = normalizeInput(rawArgs);
  const errors = validateSchema(LFP_PARAMETERS, raw, 'args');
  if (errors.length) return validationFailure('pnp_lfp', errors);
  return toToolResult(executeLfp(raw));
}

async function executeCircuitTool(rawArgs) {
  const raw = normalizeInput(rawArgs);
  const errors = validateSchema(CIRCUIT_PARAMETERS, raw, 'args');
  if (errors.length) return validationFailure('pnp_circuit', errors);
  return toToolResult(executeCircuit(raw));
}

export function apply(ctx, _config = {}) {
  let capturedWorkingDirectory = null;
  if (ctx && typeof ctx.get === 'function') {
    try { capturedWorkingDirectory = ctx.get('workingDirectory') || null; } catch { capturedWorkingDirectory = null; }
  }
  if (!capturedWorkingDirectory && ctx && ctx.workingDirectory) capturedWorkingDirectory = ctx.workingDirectory;
  const workspaceOf = makeWorkspaceResolver(capturedWorkingDirectory);

  const definitions = [
    {
      name: 'pnp_lab',
      description: LAB_DESCRIPTION,
      parameters: LAB_PARAMETERS,
      isConcurrencySafe: (args) => isLabReadOnly(args?.action),
      execute: (args, exec) => executeLabTool(args, exec, workspaceOf),
    },
    {
      name: 'pnp_lfp',
      description: LFP_DESCRIPTION,
      parameters: LFP_PARAMETERS,
      isConcurrencySafe: () => true,
      execute: (args) => executeLfpTool(args),
    },
    {
      name: 'pnp_circuit',
      description: CIRCUIT_DESCRIPTION,
      parameters: CIRCUIT_PARAMETERS,
      isConcurrencySafe: () => true,
      execute: (args) => executeCircuitTool(args),
    },
  ];

  const disposers = [];
  try {
    for (const definition of definitions) {
      const dispose = ctx.tools.register({
        ...definition,
        host: 'bound',
        timeoutMs: 30000,
        output: { schema: PNP_OUTPUT, render },
      });
      if (typeof dispose === 'function') disposers.push(dispose);
    }
  } catch (error) {
    for (let index = disposers.length - 1; index >= 0; index -= 1) {
      try { disposers[index](); } catch { /* continue cleanup */ }
    }
    throw error;
  }
  return () => {
    for (let index = disposers.length - 1; index >= 0; index -= 1) {
      try { disposers[index](); } catch { /* continue cleanup */ }
    }
  };
}
