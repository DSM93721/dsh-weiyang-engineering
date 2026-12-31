// Workspace-level durable ledger for Weiyang. A workspace is the continuity
// unit: every session in the same workspace shares one campaign ledger. Writes
// are serialized with a short-lived lock file and replaced atomically.
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  applyOp, canonicalize, initialState, normalizeState,
} from './engine.js';

export const MAX_LEDGER_BYTES = 8 * 1024 * 1024;
const LOCK_STALE_MS = 30_000;
const LOCK_LIVE_MAX_MS = 5 * 60_000;
const LOCK_WAIT_MS = 5_000;
const LOCK_OWNER = 'owner.json';

export function workspaceLedgerPath(workspace) {
  return join(resolve(workspace), '.dsh', 'weiyang', 'ledger.json');
}

export function workspaceLockPath(workspace) {
  return join(resolve(workspace), '.dsh', 'weiyang', 'ledger.lock');
}

function failure(error, message) {
  return { ok: false, error, message };
}

function unsafe(message) {
  return new Error(`WEIYANG_LEDGER_UNSAFE_PATH: ${message}`);
}

export function assertSafeWorkspacePath(workspace, targetPath, { expectFile = false } = {}) {
  const root = resolve(workspace);
  const target = resolve(targetPath);
  const rel = relative(root, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw unsafe(`target escapes workspace: ${target}`);
  let current = root;
  const parts = rel.split(sep).filter(Boolean);
  for (let index = 0; index < parts.length; index += 1) {
    current = join(current, parts[index]);
    let stat;
    try {
      stat = lstatSync(current);
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return;
      throw error;
    }
    if (stat.isSymbolicLink()) throw unsafe(`${current} is a symbolic link or junction`);
    if (index === parts.length - 1 && expectFile && !stat.isFile()) throw unsafe(`${current} is not a regular file`);
  }
}

function readJsonIfRegular(file, { rejectSymlink = true } = {}) {
  let stat;
  try {
    // Distinguish "missing" from "unreadable": existsSync can hide EACCES and
    // let a later write replace a file we never managed to read.
    stat = rejectSymlink ? lstatSync(file) : statSync(file);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
  if (stat.isSymbolicLink()) throw unsafe(`${file} is a symbolic link or junction`);
  if (!stat.isFile()) throw unsafe(`${file} is not a regular file`);
  if (stat.size > MAX_LEDGER_BYTES) throw new Error('WEIYANG_LEDGER_TOO_LARGE');
  return readFileSync(file, 'utf8');
}

function normalizeLoaded(raw) {
  const parsed = JSON.parse(raw);
  return normalizeState(parsed);
}

export function readLedger(workspace) {
  try {
    const path = workspaceLedgerPath(workspace);
    assertSafeWorkspacePath(workspace, path, { expectFile: true });
    const raw = readJsonIfRegular(path);
    if (raw === null) return { ok: true, state: initialState(), path, exists: false };
    return { ok: true, state: normalizeLoaded(raw), path, exists: true };
  } catch (error) {
    const message = String(error?.message || error);
    if (message.startsWith('WEIYANG_LEDGER_UNSAFE_PATH')) return failure('WEIYANG_LEDGER_UNSAFE_PATH', message);
    if (message === 'WEIYANG_LEDGER_TOO_LARGE') return failure('WEIYANG_LEDGER_TOO_LARGE', '工作区 ledger 超过 8 MiB；拒绝读取或覆盖。');
    return failure('WEIYANG_LEDGER_READ_FAILED', `工作区 ledger 无法解析或已损坏：${message}；不会覆盖它。`);
  }
}

export function atomicWriteJson(file, value) {
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  const data = `${JSON.stringify(value, null, 2)}\n`;
  let fd = null;
  try {
    fd = openSync(temp, 'wx', 0o600);
    writeFileSync(fd, data, { encoding: 'utf8', mode: 0o600 });
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameSync(temp, file);
  } catch (error) {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* preserve original error */ }
    }
    try { unlinkSync(temp); } catch { /* ignore cleanup */ }
    throw error;
  }
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function parseOwner(text) {
  try {
    const info = JSON.parse(text);
    if (!info || typeof info !== 'object' || !Number.isInteger(info.pid)
      || !Number.isFinite(info.at) || typeof info.token !== 'string' || !info.token) return null;
    return info;
  } catch {
    return null;
  }
}

function readOwnerFile(file) {
  try {
    const stat = lstatSync(file);
    if (stat.isSymbolicLink()) throw unsafe(`${file} is a symbolic link or junction`);
    if (!stat.isFile() || stat.size > 4096) return null;
    return parseOwner(readFileSync(file, 'utf8'));
  } catch (error) {
    if (String(error?.message || '').startsWith('WEIYANG_LEDGER_UNSAFE_PATH')) throw error;
    return null;
  }
}

// Inspect either our directory lock (the current format) or a regular file
// lock (legacy/foreign lock or the empty-file probe). Never treat a fresh
// empty file as stale: that is the window between creation and owner publish.
function inspectLock(lockPath) {
  let stat;
  try {
    stat = lstatSync(lockPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
  if (stat.isSymbolicLink()) throw unsafe(`${lockPath} is a symbolic link or junction`);
  let info = null;
  if (stat.isDirectory()) {
    info = readOwnerFile(join(lockPath, LOCK_OWNER));
  } else if (stat.isFile()) {
    if (stat.size <= 4096) {
      try { info = parseOwner(readFileSync(lockPath, 'utf8')); } catch { info = null; }
    }
  } else {
    return { type: 'other', info: null, ageMs: Math.max(0, Date.now() - stat.mtimeMs) };
  }
  const ageMs = info && Number.isFinite(info.at)
    ? Math.max(0, Date.now() - info.at)
    : Math.max(0, Date.now() - stat.mtimeMs);
  return { type: stat.isDirectory() ? 'directory' : 'file', info, ageMs };
}

function lockIsStale(state) {
  if (!state) return true;
  if (state.type === 'other') return false; // unknown object: fail closed, never delete
  if (state.info) {
    if (!pidAlive(state.info.pid)) return true;
    // A live writer should finish well before this. The longer live-PID grace
    // avoids stealing a lock from a temporarily descheduled writer.
    return state.ageMs > LOCK_LIVE_MAX_MS;
  }
  // Owner file not published yet, or an empty/foreign lock. Wait for the
  // publication window instead of treating a fresh lock as stale.
  return state.ageMs > LOCK_STALE_MS;
}

function createLockDirectory(lockPath, token) {
  try {
    mkdirSync(lockPath, { mode: 0o700 });
  } catch (error) {
    // EPERM/ENOENT can appear transiently on Windows while another contender
    // is deleting/recreating the lock directory (delete-pending). Treat them
    // like contention and let acquireLock's bounded retry loop re-inspect.
    if (['EEXIST', 'ENOTDIR', 'EPERM', 'ENOENT'].includes(error?.code)) return false;
    throw error;
  }
  try {
    writeFileSync(
      join(lockPath, LOCK_OWNER),
      `${JSON.stringify({ pid: process.pid, at: Date.now(), token })}\n`,
      { encoding: 'utf8', mode: 0o600, flag: 'wx' },
    );
  } catch (error) {
    try { rmSync(lockPath, { recursive: true, force: true }); } catch { /* preserve original error */ }
    throw error;
  }
  return true;
}

export function releaseLock(lockPath, lock) {
  try {
    const state = inspectLock(lockPath);
    if (state?.info?.token === lock.token) {
      removeLockPath(lockPath, 'release');
    }
  } catch { /* ignore cleanup errors; stale recovery handles the rest */ }
}

// Move the lock out of the shared path before deleting it. Recursively
// deleting the lock directory in place can race with a waiter that creates a
// fresh lock after seeing the directory disappear; the old deletion walk may
// then remove the new owner file. A unique quarantine path makes that
// impossible on Windows and POSIX alike.
function removeLockPath(lockPath, suffix) {
  const quarantine = `${lockPath}.${process.pid}.${randomUUID()}.${suffix}`;
  renameSync(lockPath, quarantine);
  try {
    rmSync(quarantine, { recursive: true, force: true, maxRetries: 5, retryDelay: 25 });
  } catch { /* best-effort cleanup; the shared lock path is already free */ }
}

// A short-lived exclusive guard serializes stale-lock recovery. A recovery
// guard is itself a directory: its existence is the claim, so a waiters never
// mistakes a freshly-created guard for a stale one while its owner is writing.
function acquireRecoveryGuard(lockPath, token) {
  const guardPath = `${lockPath}.recover`;
  const quarantine = `${guardPath}.${process.pid}.${randomUUID()}.stale`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (createLockDirectory(guardPath, token)) return { path: guardPath, token };
    const guard = inspectLock(guardPath);
    if (!guard) continue;
    if (!lockIsStale(guard)) return null;
    // Atomic rename elects one stale-guard reclaimer. If another contender
    // recreated the guard first, this rename fails or moves that guard, which
    // is rechecked by the next inspect; only the renamed directory is removed.
    try {
      renameSync(guardPath, quarantine);
    } catch {
      continue;
    }
    try { rmSync(quarantine, { recursive: true, force: true, maxRetries: 5, retryDelay: 25 }); } catch { /* ignore */ }
  }
  return null;
}

function releaseRecoveryGuard(guard) {
  try {
    const state = inspectLock(guard.path);
    if (state?.info?.token === guard.token) {
      removeLockPath(guard.path, 'guard-release');
    }
  } catch { /* ignore */ }
}

function recoverStaleLock(lockPath, token) {
  const guard = acquireRecoveryGuard(lockPath, token);
  if (!guard) return false;
  try {
    // Revalidate under the exclusive guard: another writer may have replaced
    // the stale lock while we were acquiring the guard.
    const current = inspectLock(lockPath);
    if (!current) return createLockDirectory(lockPath, token);
    if (!lockIsStale(current)) return false;
    if (current.type !== 'directory' && current.type !== 'file') return false;
    removeLockPath(lockPath, 'stale');
    return createLockDirectory(lockPath, token);
  } finally {
    releaseRecoveryGuard(guard);
  }
}

export function acquireLock(lockPath) {
  const token = randomUUID();
  const started = Date.now();
  for (;;) {
    if (createLockDirectory(lockPath, token)) return { path: lockPath, token };
    const observed = inspectLock(lockPath);
    if (!observed) continue;
    if (lockIsStale(observed)) {
      if (recoverStaleLock(lockPath, token)) return { path: lockPath, token };
    }
    if (Date.now() - started >= LOCK_WAIT_MS) throw new Error('WEIYANG_BUSY');
    sleep(25);
  }
}

function payloadHash(op, args) {
  return createHash('sha256').update(JSON.stringify(canonicalize({ op, args })), 'utf8').digest('hex');
}

export function publicStorage(workspace) {
  return { kind: 'workspace', path: workspaceLedgerPath(workspace), shared: true, fallback: false };
}

// Apply one write with lock + idempotency. `op`/`args` must already be shape
// validated and secret-scanned by the caller.
export function runWrite({ op, args, requestId, workspace, sessionId, now = Date.now() }) {
  if (!workspace) return failure('WEIYANG_NO_WORKSPACE', '当前调用没有可解析的工作目录。');
  const path = workspaceLedgerPath(workspace);
  const lockPath = workspaceLockPath(workspace);
  let lock = null;
  try {
    assertSafeWorkspacePath(workspace, dirname(path));
    assertSafeWorkspacePath(workspace, path, { expectFile: true });
    assertSafeWorkspacePath(workspace, lockPath);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    assertSafeWorkspacePath(workspace, dirname(path));
    lock = acquireLock(lockPath);
    const loaded = readLedger(workspace);
    if (!loaded.ok) return loaded;
    const state = loaded.state;
    const hash = payloadHash(op, args);
    let key = null;
    if (requestId) {
      key = `${op}:${requestId}`;
      const previous = state.requests && Object.hasOwn(state.requests, key) ? state.requests[key] : null;
      if (previous) {
        if (previous.payloadHash !== hash) {
          return failure('WEIYANG_IDEMPOTENCY_CONFLICT', `requestId ${requestId} 已用于同一 op 的不同载荷；本次未写入。`);
        }
        return { ...previous.response, replayed: true };
      }
    }
    const applied = applyOp(state, op, args, { sessionId, now });
    if (!applied.ok) return applied;
    const draftState = applied.state;
    const responseBody = {
      ok: true,
      op,
      id: applied.id,
      record: applied.record,
      ...(applied.extra || {}),
      next: applied.next,
    };
    if (key) {
      draftState.requests[key] = {
        op,
        payloadHash: hash,
        at: new Date(now).toISOString(),
        response: responseBody,
      };
    }
    const data = `${JSON.stringify(draftState, null, 2)}\n`;
    if (Buffer.byteLength(data, 'utf8') > MAX_LEDGER_BYTES) {
      return failure('WEIYANG_LEDGER_TOO_LARGE', '写入后 ledger 会超过 8 MiB；本次未写入。请压缩/拆分战役。');
    }
    atomicWriteJson(path, draftState);
    return { ...responseBody, replayed: false };
  } catch (error) {
    const message = String(error?.message || error);
    if (message === 'WEIYANG_BUSY') return failure('WEIYANG_BUSY', '工作区台账正被其他进程占用；稍后重试。');
    if (message.startsWith('WEIYANG_LEDGER_UNSAFE_PATH')) return failure('WEIYANG_LEDGER_UNSAFE_PATH', message);
    if (message === 'WEIYANG_LEDGER_TOO_LARGE') return failure('WEIYANG_LEDGER_TOO_LARGE', '工作区 ledger 超过 8 MiB；未写入。');
    return failure('WEIYANG_LEDGER_WRITE_FAILED', `工作区 ledger 写入失败：${message}；未替换原文件。`);
  } finally {
    if (lock) releaseLock(lockPath, lock);
  }
}

export function readOnlyFailure(result, tool) {
  return {
    ok: false,
    error: result.error,
    text: `${tool} 未读取：${result.message}`,
    message: result.message,
  };
}
