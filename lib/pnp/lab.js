// P/NP Lab: a local claim graph and barrier checklist. A path to a target is a
// record of stated implications, not a proof. The workspace ledger path
// (.pnp-lab/claims.json) and its v1 shape are kept for compatibility with the
// standalone PNP labs that previously lived in this workspace.
import { lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  acquireLock,
  assertSafeWorkspacePath,
  atomicWriteJson,
  releaseLock,
} from '../store.js';

export const LAB_ACTIONS = [
  'claim_add',
  'claim_update',
  'claim_link',
  'claim_list',
  'claim_report',
  'barrier',
  'status',
  'help',
];
export const LAB_STATUSES = ['proved', 'conditional', 'open', 'external', 'failed', 'note'];
export const LAB_RELATIONS = ['implies', 'equivalent', 'contradicts'];
export const LAB_DEFAULT_TARGET = 'P_ne_NP';
export const MAX_CLAIMS_BYTES = 2 * 1024 * 1024;

const READ_ONLY_ACTIONS = ['claim_list', 'claim_report', 'barrier', 'status', 'help'];
const DANGEROUS_IDS = new Set(['__proto__', 'constructor', 'prototype']);

export function workspaceClaimsPath(workspace) {
  return join(resolve(workspace), '.pnp-lab', 'claims.json');
}

export function isLabReadOnly(action) {
  return READ_ONLY_ACTIONS.includes(action);
}

function emptyStore() {
  return { version: 1, claims: {}, links: [] };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validClaimId(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 120
    && value.trim() === value
    && !/[\u0000-\u001f\u007f]/.test(value)
    && !DANGEROUS_IDS.has(value);
}

function normalizeStore(parsed) {
  if (!isPlainObject(parsed)) throw new Error('claims store root must be an object');
  if (parsed.version !== undefined && parsed.version !== 1) {
    throw new Error(`unsupported claims store version: ${String(parsed.version)}`);
  }
  if (!isPlainObject(parsed.claims)) throw new Error('claims store must contain a claims object');
  if (!Array.isArray(parsed.links)) throw new Error('claims store must contain a links array');

  const claims = {};
  for (const [id, raw] of Object.entries(parsed.claims)) {
    if (!validClaimId(id)) throw new Error(`invalid claim id in store: ${JSON.stringify(id).slice(0, 140)}`);
    if (!isPlainObject(raw)) throw new Error(`claim ${id} is not an object`);
    if (typeof raw.statement !== 'string' || raw.statement.length === 0) throw new Error(`claim ${id} has no statement`);
    if (!LAB_STATUSES.includes(raw.status)) throw new Error(`claim ${id} has an unknown status`);
    if (raw.notes !== undefined && typeof raw.notes !== 'string') throw new Error(`claim ${id} has non-string notes`);
    if (raw.updatedAt !== undefined && typeof raw.updatedAt !== 'string') throw new Error(`claim ${id} has non-string updatedAt`);
    claims[id] = {
      id,
      statement: raw.statement,
      status: raw.status,
      notes: raw.notes ?? '',
      updatedAt: raw.updatedAt ?? '',
    };
  }

  const links = [];
  for (const raw of parsed.links) {
    if (!isPlainObject(raw)) throw new Error('link entry is not an object');
    if (!validClaimId(raw.from) || !validClaimId(raw.to)) throw new Error('link endpoint id is invalid');
    if (!LAB_RELATIONS.includes(raw.relation)) throw new Error(`link ${raw.from} -> ${raw.to} has an unknown relation`);
    if (raw.assumption !== undefined && typeof raw.assumption !== 'string') throw new Error('link assumption must be a string');
    if (raw.updatedAt !== undefined && typeof raw.updatedAt !== 'string') throw new Error('link updatedAt must be a string');
    links.push({
      from: raw.from,
      to: raw.to,
      relation: raw.relation,
      assumption: raw.assumption ?? '',
      updatedAt: raw.updatedAt ?? '',
    });
  }
  return { version: 1, claims, links };
}

function readStore(workspace) {
  const root = resolve(workspace);
  const path = workspaceClaimsPath(root);
  try {
    assertSafeWorkspacePath(root, dirname(path));
    assertSafeWorkspacePath(root, path, { expectFile: true });
    let stat;
    try {
      stat = lstatSync(path);
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, path, store: emptyStore(), exists: false };
      throw error;
    }
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('claims store is not a regular file');
    if (stat.size > MAX_CLAIMS_BYTES) throw new Error('claims store exceeds 2 MiB');
    return { ok: true, path, store: normalizeStore(JSON.parse(readFileSync(path, 'utf8'))), exists: true };
  } catch (error) {
    const message = String(error?.message || error);
    const errorCode = message.startsWith('WEIYANG_LEDGER_UNSAFE_PATH') ? 'PNP_LEDGER_UNSAFE_PATH' : 'PNP_LEDGER_READ_FAILED';
    return {
      ok: false,
      error: errorCode,
      message: `${message.slice(0, 300)}；不会覆盖现有文件。`,
    };
  }
}

function mapWriteFailure(error) {
  const message = String(error?.message || error);
  if (message === 'WEIYANG_BUSY') return { ok: false, error: 'PNP_BUSY', message: 'P/NP claims store 正被其他进程占用；请稍后重试。' };
  if (message.startsWith('WEIYANG_LEDGER_UNSAFE_PATH')) {
    return { ok: false, error: 'PNP_LEDGER_UNSAFE_PATH', message: message.replace(/^WEIYANG_LEDGER_UNSAFE_PATH/, 'PNP_LEDGER_UNSAFE_PATH') };
  }
  return { ok: false, error: 'PNP_LEDGER_WRITE_FAILED', message: `claims store 写入失败：${message}；未替换原文件。` };
}

function mutateStore(workspace, mutate) {
  const root = resolve(workspace);
  const path = workspaceClaimsPath(root);
  const lockPath = join(dirname(path), 'claims.lock');
  let lock = null;
  try {
    assertSafeWorkspacePath(root, dirname(path));
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    assertSafeWorkspacePath(root, dirname(path));
    assertSafeWorkspacePath(root, path, { expectFile: true });
    assertSafeWorkspacePath(root, lockPath);
    lock = acquireLock(lockPath);
    const loaded = readStore(root);
    if (!loaded.ok) return { ok: false, error: loaded.error, message: loaded.message };
    const outcome = mutate(loaded.store);
    if (!outcome.ok) return outcome;
    if (outcome.changed !== false) {
      const data = `${JSON.stringify(outcome.store, null, 2)}\n`;
      if (Buffer.byteLength(data, 'utf8') > MAX_CLAIMS_BYTES) {
        return { ok: false, error: 'PNP_LEDGER_TOO_LARGE', message: '写入后 claims store 会超过 2 MiB；本次未写入。' };
      }
      atomicWriteJson(path, outcome.store);
    }
    return { ok: true, path, response: outcome.response };
  } catch (error) {
    return mapWriteFailure(error);
  } finally {
    if (lock) releaseLock(lockPath, lock);
  }
}

function adjacency(store) {
  const adj = new Map();
  for (const id of Object.keys(store.claims)) adj.set(id, []);
  for (const link of store.links) {
    if (!store.claims[link.from] || !store.claims[link.to]) continue;
    if (link.relation === 'implies' || link.relation === 'equivalent') {
      adj.get(link.from).push({ to: link.to, relation: link.relation, assumption: link.assumption ?? '' });
    }
    if (link.relation === 'equivalent') {
      adj.get(link.to).push({ to: link.from, relation: 'equivalent', assumption: link.assumption ?? '' });
    }
  }
  return adj;
}

function shortestPath(adj, start, goal) {
  const queue = [[start]];
  const seen = new Set([start]);
  while (queue.length > 0) {
    const path = queue.shift();
    const last = path[path.length - 1];
    if (last === goal) return path;
    for (const edge of adj.get(last) ?? []) {
      if (!seen.has(edge.to)) {
        seen.add(edge.to);
        queue.push([...path, edge.to]);
      }
    }
  }
  return null;
}

function directImpliers(store, target) {
  return store.links
    .filter((link) => (link.relation === 'implies' || link.relation === 'equivalent')
      && link.to === target && Object.hasOwn(store.claims, link.from))
    .map((link) => ({
      id: link.from,
      relation: link.relation,
      assumption: link.assumption ?? '',
      status: store.claims[link.from].status,
    }));
}

export function report(store, target = LAB_DEFAULT_TARGET) {
  const adj = adjacency(store);
  const impliers = [];
  for (const id of Object.keys(store.claims)) {
    if (id === target) continue;
    const path = shortestPath(adj, id, target);
    if (path) {
      impliers.push({
        id,
        status: store.claims[id].status,
        path,
        length: path.length - 1,
      });
    }
  }
  impliers.sort((a, b) => a.length - b.length || a.id.localeCompare(b.id));

  const equivalents = Object.keys(store.claims)
    .filter((id) => id !== target
      && Boolean(shortestPath(adj, id, target))
      && Boolean(shortestPath(adj, target, id)));

  const cycles = [];
  for (const link of store.links) {
    if ((link.relation === 'implies' || link.relation === 'equivalent')
      && Object.hasOwn(store.claims, link.from) && Object.hasOwn(store.claims, link.to)) {
      const back = shortestPath(adj, link.to, link.from);
      if (back) cycles.push({ from: link.from, to: link.to, back });
    }
  }

  return {
    ok: true,
    target,
    claimCount: Object.keys(store.claims).length,
    linkCount: store.links.length,
    directImpliers: directImpliers(store, target),
    allImpliers: impliers,
    equivalents,
    contradicts: store.links.filter((link) => link.relation === 'contradicts'),
    cycles,
    note: 'A path to the target is a record of stated implications, not a proof. Check each link and its status.',
  };
}

export function barrierNotes(args) {
  const warnings = [];
  if (args.relativizes === true) {
    warnings.push('Relativizes: Baker–Gill–Solovay gives both P^X=NP^X and P^Y≠NP^Y, so a purely relativizing argument cannot settle P vs NP.');
  }
  if (args.natural === true) {
    warnings.push('Natural proof: the Razborov–Rudich barrier applies under strong PRF assumptions; a natural Boolean circuit lower bound would need an escape.');
  }
  if (args.algebrizes === true) {
    warnings.push('Algebrizes: Aaronson–Wigderson-style algebraic oracle separations block a large class of algebraic techniques.');
  }
  if (args.uses_blackbox === true) {
    warnings.push('Black-box: black-box access to circuits/machines generally relativizes; check what non-black-box property is used.');
  }
  if (args.uniform === false) {
    warnings.push('Non-uniform: VP/VNP and P/poly are non-uniform. A non-uniform algebraic lower bound or a circuit family does not directly give a uniform P-time algorithm/decision.');
  }
  if (args.uses_order === false) {
    warnings.push('No order: unordered FO(LFP) is strictly weaker than P; the unordered SAT∉FO(LFP) theorem does not separate P and NP.');
  }
  if (args.circuit_nonuniform === true) {
    warnings.push('Circuit lower bounds: a Boolean circuit lower bound gives P/poly (non-uniform), not automatically P≠NP unless it is strong enough for an unconditional separation or combined with uniformity/other structure.');
  }
  if (warnings.length === 0) {
    warnings.push('No listed barrier flag was set. That does not validate the argument; it only means these quick checks found nothing.');
  }
  return {
    ok: true,
    checklist: {
      relativizes: args.relativizes ?? null,
      natural: args.natural ?? null,
      algebrizes: args.algebrizes ?? null,
      uses_blackbox: args.uses_blackbox ?? null,
      uniform: args.uniform ?? null,
      uses_order: args.uses_order ?? null,
      circuit_nonuniform: args.circuit_nonuniform ?? null,
    },
    warnings,
    note: 'This is a barrier checklist, not a proof verifier.',
  };
}

function helpPayload(workspace) {
  return {
    ok: true,
    actions: [
      'claim_add: add a claim (id, statement, status, notes)',
      'claim_update: update an existing claim (id, statement?, status?, notes?)',
      'claim_link: add a link (from, to, relation, assumption?)',
      'claim_list: list claims, optionally filtered by status',
      'claim_report: paths to target (default P_ne_NP) and cycles',
      'barrier: checklist from relativizes/natural/algebrizes/uses_blackbox/uniform/uses_order/circuit_nonuniform',
      'status: show the store path and counts',
    ],
    store: workspace ? workspaceClaimsPath(workspace) : null,
  };
}

function failure(error, message) {
  return { ok: false, error, message };
}

function validateClaimText(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return failure('PNP_INVALID_INPUT', `${field} must be a non-empty string`);
  }
  return null;
}

export async function executeLab(args, workspace) {
  const action = args?.action;
  if (!LAB_ACTIONS.includes(action)) return failure('PNP_UNKNOWN_ACTION', `unknown action: ${String(action)}`);
  if (action === 'help') return helpPayload(workspace || null);
  if (action === 'barrier') return barrierNotes(args);
  if (!workspace) return failure('PNP_NO_WORKSPACE', '当前调用没有可解析的工作目录；没有读取或写入任何文件。');

  if (action === 'status') {
    const loaded = readStore(workspace);
    if (!loaded.ok) return failure(loaded.error, loaded.message);
    const statuses = {};
    for (const claim of Object.values(loaded.store.claims)) {
      statuses[claim.status] = (statuses[claim.status] ?? 0) + 1;
    }
    return {
      ok: true,
      store: loaded.path,
      claims: Object.keys(loaded.store.claims).length,
      links: loaded.store.links.length,
      statuses,
    };
  }

  if (action === 'claim_list') {
    const loaded = readStore(workspace);
    if (!loaded.ok) return failure(loaded.error, loaded.message);
    let claims = Object.values(loaded.store.claims);
    if (args.status) claims = claims.filter((claim) => claim.status === args.status);
    return {
      ok: true,
      action,
      count: claims.length,
      claims: claims.sort((a, b) => a.id.localeCompare(b.id)),
      store: loaded.path,
    };
  }

  if (action === 'claim_report') {
    const loaded = readStore(workspace);
    if (!loaded.ok) return failure(loaded.error, loaded.message);
    return report(loaded.store, args.target || LAB_DEFAULT_TARGET);
  }

  const outcome = mutateStore(workspace, (store) => {
    const now = new Date().toISOString();

    if (action === 'claim_add') {
      if (!validClaimId(args.id)) return failure('PNP_INVALID_ID', 'claim_add requires a non-empty, trimmed id of at most 120 characters');
      const textError = validateClaimText(args.statement, 'statement');
      if (textError) return textError;
      if (!LAB_STATUSES.includes(args.status)) return failure('PNP_INVALID_STATUS', `unknown status: ${String(args.status)}`);
      if (args.notes !== undefined && typeof args.notes !== 'string') return failure('PNP_INVALID_INPUT', 'notes must be a string');
      if (Object.hasOwn(store.claims, args.id)) {
        return failure('PNP_CLAIM_EXISTS', `claim id already exists: ${args.id}; use claim_update`);
      }
      const claim = {
        id: args.id,
        statement: args.statement.trim(),
        status: args.status,
        notes: args.notes ?? '',
        updatedAt: now,
      };
      return {
        ok: true,
        changed: true,
        store: { ...store, claims: { ...store.claims, [args.id]: claim } },
        response: { action, claim },
      };
    }

    if (action === 'claim_update') {
      if (!validClaimId(args.id)) return failure('PNP_INVALID_ID', 'claim_update requires a valid id');
      if (!Object.hasOwn(store.claims, args.id)) return failure('PNP_CLAIM_NOT_FOUND', `unknown claim: ${args.id}`);
      if (args.statement !== undefined) {
        const textError = validateClaimText(args.statement, 'statement');
        if (textError) return textError;
      }
      if (args.status !== undefined && !LAB_STATUSES.includes(args.status)) {
        return failure('PNP_INVALID_STATUS', `unknown status: ${String(args.status)}`);
      }
      if (args.notes !== undefined && typeof args.notes !== 'string') return failure('PNP_INVALID_INPUT', 'notes must be a string');
      const claim = {
        ...store.claims[args.id],
        ...(args.statement !== undefined ? { statement: args.statement.trim() } : {}),
        ...(args.status !== undefined ? { status: args.status } : {}),
        ...(args.notes !== undefined ? { notes: args.notes } : {}),
        updatedAt: now,
      };
      return {
        ok: true,
        changed: true,
        store: { ...store, claims: { ...store.claims, [args.id]: claim } },
        response: { action, claim },
      };
    }

    if (action === 'claim_link') {
      if (!validClaimId(args.from) || !validClaimId(args.to)) {
        return failure('PNP_INVALID_ID', 'claim_link requires valid from and to ids');
      }
      if (!LAB_RELATIONS.includes(args.relation)) return failure('PNP_INVALID_RELATION', `unknown relation: ${String(args.relation)}`);
      if (!Object.hasOwn(store.claims, args.from) || !Object.hasOwn(store.claims, args.to)) {
        return failure('PNP_CLAIM_NOT_FOUND', 'both claims must exist');
      }
      if (args.assumption !== undefined && typeof args.assumption !== 'string') {
        return failure('PNP_INVALID_INPUT', 'assumption must be a string');
      }
      const assumption = args.assumption ?? '';
      const duplicate = store.links.some((link) => link.from === args.from
        && link.to === args.to && link.relation === args.relation
        && (link.assumption ?? '') === assumption);
      if (duplicate) {
        return { ok: true, changed: false, store, response: { action, message: 'link already exists' } };
      }
      const link = {
        from: args.from,
        to: args.to,
        relation: args.relation,
        assumption,
        updatedAt: now,
      };
      return {
        ok: true,
        changed: true,
        store: { ...store, links: [...store.links, link] },
        response: { action, link },
      };
    }

    return failure('PNP_UNKNOWN_ACTION', `unknown action: ${String(action)}`);
  });

  if (!outcome.ok) return failure(outcome.error, outcome.message);
  return { ok: true, ...outcome.response, store: outcome.path };
}
