// Durable, session-scoped ledger storage for the Taihe plugin. The engine stays
// pure; this module owns files, locking,
// fallback reconciliation, atomic replacement, and error classification.

import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  lstatSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  ALL_MAPS,
  OPTIONAL_MAPS,
  canonicalize,
  initialState,
  normalizeState,
  sessionFileStem,
} from './engine.js';

const MAX_LEDGER_BYTES = 8 * 1024 * 1024;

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
  } catch (err) {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // Preserve the original write error.
      }
    }
    try {
      unlinkSync(temp);
    } catch {
      // Ignore cleanup errors.
    }
    throw err;
  }
}

function isDirWritable(dir) {
  let probe = null;
  let fd = null;
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    probe = join(dir, `.write-probe-${process.pid}-${randomUUID()}.tmp`);
    fd = openSync(probe, 'wx', 0o600);
    writeFileSync(fd, 'ok', { encoding: 'utf8', mode: 0o600 });
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    unlinkSync(probe);
    probe = null;
    return true;
  } catch {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // Ignore probe cleanup errors.
      }
    }
    if (probe) {
      try {
        unlinkSync(probe);
      } catch {
        // Ignore probe cleanup errors.
      }
    }
    return false;
  }
}

function fallbackFilePath(sessionId, workspace) {
  const stem = sessionFileStem(sessionId);
  const workspaceKey = createHash('sha256').update(resolve(workspace), 'utf8').digest('hex').slice(0, 8);
  return join(tmpdir(), 'dsh-taihe', 'sessions', `${stem}-${workspaceKey}.json`);
}

function fallbackLockPath(sessionId, workspace) {
  const stem = sessionFileStem(sessionId);
  const workspaceKey = createHash('sha256').update(resolve(workspace), 'utf8').digest('hex').slice(0, 8);
  return join(tmpdir(), 'dsh-taihe', 'locks', `${stem}-${workspaceKey}`);
}

function readStateObject(file) {
  try {
    if (statSync(file).size > MAX_LEDGER_BYTES) return null;
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.version !== 1) return null;
    for (const mapName of ALL_MAPS) {
      // Older ledgers predate optional maps (0.4.x lacks `clarifications`,
      // 0.5.x lacks `incidents`, 0.6.x lacks `archives`, 0.7.x lacks `designs`);
      // accept them read-only and let normalizeState fill them in memory until
      // the next successful write.
      if (OPTIONAL_MAPS.includes(mapName) && parsed[mapName] === undefined) continue;
      if (!parsed[mapName] || typeof parsed[mapName] !== 'object' || Array.isArray(parsed[mapName])) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function stableJson(value) {
  return JSON.stringify(canonicalize(value));
}

function unsafePath(message) {
  return new Error(`TAIHE_LEDGER_UNSAFE_PATH: ${message}`);
}

// Refuse to follow a symlink/junction or a non-regular ledger file. The
// workspace path components are checked separately so a linked .dsh, taihe,
// or sessions directory cannot silently redirect this session's ledger.
function assertSafeWorkspacePath(workspace, targetPath, { expectFile = false } = {}) {
  const root = resolve(workspace);
  const target = resolve(targetPath);
  const rel = relative(root, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw unsafePath(`target escapes workspace: ${target}`);
  }
  let current = root;
  const parts = rel.split(sep).filter(Boolean);
  for (let index = 0; index < parts.length; index += 1) {
    current = join(current, parts[index]);
    let stat;
    try {
      stat = lstatSync(current);
    } catch (err) {
      if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return;
      throw err;
    }
    if (stat.isSymbolicLink()) {
      throw unsafePath(`${current} is a symbolic link or junction`);
    }
    if (index === parts.length - 1 && expectFile && !stat.isFile()) {
      throw unsafePath(`${current} is not a regular file`);
    }
  }
}

function ledgerContains(sup, sub) {
  if (!sup || !sub || !Number.isInteger(sup.order) || !Number.isInteger(sub.order)) return false;
  if (sup.order < sub.order) return false;
  for (const mapName of ALL_MAPS) {
    for (const record of Object.values(sub[mapName] || {})) {
      const other = sup[mapName]?.[record?.id];
      if (!other || stableJson(other) !== stableJson(record)) return false;
    }
  }
  for (const [key, entry] of Object.entries(sub.requests || {})) {
    const other = sup.requests?.[key];
    if (!other || stableJson(other) !== stableJson(entry)) return false;
  }
  return true;
}

function resolveStorage(sessionId, workspace) {
  const stem = sessionFileStem(sessionId);
  const primaryDir = join(workspace, '.dsh', 'taihe', 'sessions');
  const primaryPath = join(primaryDir, `${stem}.json`);
  const fallbackDir = join(tmpdir(), 'dsh-taihe', 'sessions');
  const fallbackPath = fallbackFilePath(sessionId, workspace);

  assertSafeWorkspacePath(workspace, primaryDir);
  if (isDirWritable(primaryDir)) {
    assertSafeWorkspacePath(workspace, primaryPath, { expectFile: true });
    if (existsSync(fallbackPath)) {
      const fallback = readStateObject(fallbackPath);
      if (!fallback) {
        throw new Error('TAIHE_LEDGER_READ_FAILED: fallback ledger is unreadable or corrupt; not overwriting it');
      }
      if (!existsSync(primaryPath)) {
        atomicWriteJson(primaryPath, fallback);
      } else {
        const primary = readStateObject(primaryPath);
        if (!primary) {
          throw new Error('TAIHE_LEDGER_READ_FAILED: workspace ledger is unreadable or corrupt; not overwriting it');
        }
        const fallbackInPrimary = ledgerContains(primary, fallback);
        const primaryInFallback = ledgerContains(fallback, primary);
        if (!fallbackInPrimary && !primaryInFallback) {
          throw new Error(
            `TAIHE_LEDGER_CONFLICT: workspace and fallback ledgers diverged independently (${primaryPath} ; ${fallbackPath}); refusing to choose or merge silently`,
          );
        }
        if (primaryInFallback && !fallbackInPrimary) {
          atomicWriteJson(primaryPath, fallback);
        }
      }
      try {
        unlinkSync(fallbackPath);
      } catch {
        // The reconciled workspace copy is authoritative; a leftover identical
        // or subset fallback is handled with a conflict check on the next write.
      }
    }
    return { kind: 'workspace', fallback: false, dir: primaryDir, path: primaryPath, workspace };
  }

  if (isDirWritable(fallbackDir)) {
    if (existsSync(primaryPath)) {
      const primary = readStateObject(primaryPath);
      if (!primary) {
        throw new Error('TAIHE_LEDGER_READ_FAILED: workspace ledger exists but is unreadable or corrupt; refusing to overwrite it');
      }
      if (!existsSync(fallbackPath)) {
        atomicWriteJson(fallbackPath, primary);
      } else {
        const fallback = readStateObject(fallbackPath);
        if (!fallback) {
          throw new Error('TAIHE_LEDGER_READ_FAILED: fallback ledger is unreadable or corrupt; not overwriting it');
        }
        const fallbackInPrimary = ledgerContains(primary, fallback);
        const primaryInFallback = ledgerContains(fallback, primary);
        if (!fallbackInPrimary && !primaryInFallback) {
          throw new Error(
            `TAIHE_LEDGER_CONFLICT: workspace and fallback ledgers diverged independently (${primaryPath} ; ${fallbackPath}); refusing to choose or merge silently`,
          );
        }
        if (fallbackInPrimary) atomicWriteJson(fallbackPath, primary);
      }
    }
    return {
      kind: 'tmp',
      fallback: true,
      dir: fallbackDir,
      path: fallbackPath,
      primaryPath,
      workspace,
      note: `工作区台账目录不可写（${primaryDir}）；已退回系统临时目录 ${fallbackDir}；本次记录不随工作区保存。`,
    };
  }
  throw new Error('TAIHE_LEDGER_UNAVAILABLE');
}

function resolveStorageReadOnly(sessionId, workspace) {
  const stem = sessionFileStem(sessionId);
  const primaryDir = join(workspace, '.dsh', 'taihe', 'sessions');
  const primaryPath = join(primaryDir, `${stem}.json`);
  const fallbackDir = join(tmpdir(), 'dsh-taihe', 'sessions');
  const fallbackPath = fallbackFilePath(sessionId, workspace);

  assertSafeWorkspacePath(workspace, primaryPath, { expectFile: true });
  if (existsSync(fallbackPath)) {
    if (!existsSync(primaryPath)) {
      return {
        kind: 'tmp',
        fallback: true,
        dir: fallbackDir,
        path: fallbackPath,
        primaryPath,
        workspace,
        note: `主台账尚未落盘或工作区暂不可写；正在只读查看系统临时目录 ${fallbackDir} 的既有台账，本次不迁移。`,
      };
    }
    const primary = readStateObject(primaryPath);
    const fallback = readStateObject(fallbackPath);
    if (!primary || !fallback) {
      throw new Error('TAIHE_LEDGER_CONFLICT: workspace and fallback ledgers both exist but cannot be compared');
    }
    const fallbackInPrimary = ledgerContains(primary, fallback);
    const primaryInFallback = ledgerContains(fallback, primary);
    if (!fallbackInPrimary && !primaryInFallback) {
      throw new Error('TAIHE_LEDGER_CONFLICT: workspace and fallback ledgers diverged independently');
    }
    if (primaryInFallback && !fallbackInPrimary) {
      return {
        kind: 'tmp',
        fallback: true,
        dir: fallbackDir,
        path: fallbackPath,
        primaryPath,
        workspace,
        note: `工作区与临时回退台账尚未合并；临时台账是严格超集，正在只读查看 ${fallbackDir} 的较新台账，本次不迁移。`,
      };
    }
  }
  return { kind: 'workspace', fallback: false, dir: primaryDir, path: primaryPath, workspace };
}

export function publicStorage(storage) {
  return {
    kind: storage.kind,
    fallback: storage.fallback,
    path: storage.path,
    workspace: storage.workspace,
    note: storage.note || null,
    ...(storage.primaryPath ? { primaryPath: storage.primaryPath } : {}),
  };
}

export function readLedger(file, sessionId) {
  let raw;
  try {
    const stat = statSync(file);
    if (stat.size > MAX_LEDGER_BYTES) {
      throw new Error(`ledger exceeds ${MAX_LEDGER_BYTES} bytes`);
    }
    raw = readFileSync(file, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') {
      return { state: initialState(sessionId), existed: false };
    }
    throw new Error(`TAIHE_LEDGER_READ_FAILED: ${String(err?.message || err)}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`TAIHE_LEDGER_READ_FAILED: invalid JSON (${String(err?.message || err)})`);
  }
  try {
    return { state: normalizeState(parsed, sessionId), existed: true };
  } catch (err) {
    throw new Error(`TAIHE_LEDGER_READ_FAILED: ${String(err?.message || err)}`);
  }
}

function classifyStorageError(err) {
  const message = String(err?.message || err);
  if (message.startsWith('TAIHE_LEDGER_UNSAFE_PATH:')) {
    return { error: 'TAIHE_LEDGER_UNSAFE_PATH', detail: message.replace(/^TAIHE_LEDGER_UNSAFE_PATH:\s*/, '') };
  }
  if (message.startsWith('TAIHE_LEDGER_CONFLICT:')) {
    return { error: 'TAIHE_LEDGER_CONFLICT', detail: message.replace(/^TAIHE_LEDGER_CONFLICT:\s*/, '') };
  }
  if (message.startsWith('TAIHE_LEDGER_READ_FAILED:')) {
    return { error: 'TAIHE_LEDGER_READ_FAILED', detail: message.replace(/^TAIHE_LEDGER_READ_FAILED:\s*/, '') };
  }
  return { error: 'TAIHE_LEDGER_UNAVAILABLE', detail: message };
}

function probeState(sessionId, workspace) {
  const stem = sessionFileStem(sessionId);
  const candidates = [
    join(workspace, '.dsh', 'taihe', 'sessions', `${stem}.json`),
    fallbackFilePath(sessionId, workspace),
  ];
  let best = null;
  let firstError = null;
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    try {
      const loaded = readLedger(path, sessionId);
      if (!best || loaded.state.order > best.order) best = loaded.state;
    } catch (err) {
      if (!firstError) firstError = err;
    }
  }
  if (!best && firstError) throw firstError;
  return best || initialState(sessionId);
}

const writeTails = new Map();

function withProcessQueue(key, fn) {
  const previous = writeTails.get(key) || Promise.resolve();
  let release;
  const gate = new Promise((resolveGate) => {
    release = resolveGate;
  });
  const tail = previous.then(() => gate);
  writeTails.set(key, tail);
  return (async () => {
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (writeTails.get(key) === tail) writeTails.delete(key);
    }
  })();
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

async function acquireFileLock(file, timeoutMs = 5000) {
  const lock = `${file}.lock`;
  const started = Date.now();
  const token = randomUUID();
  for (;;) {
    try {
      const fd = openSync(lock, 'wx');
      try {
        try {
          writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now(), token }), 'utf8');
          fsyncSync(fd);
        } finally {
          closeSync(fd);
        }
      } catch (writeErr) {
        try {
          unlinkSync(lock);
        } catch {
          // Preserve the lock write error.
        }
        throw writeErr;
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        try {
          const current = JSON.parse(readFileSync(lock, 'utf8'));
          if (current?.token === token) unlinkSync(lock);
        } catch {
          // A missing or replaced lock belongs to someone else; do not unlink it.
        }
      };
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      let raw = null;
      let info = null;
      try {
        raw = readFileSync(lock, 'utf8');
        info = JSON.parse(raw);
      } catch {
        // An owner may be between exclusive creation and writing its token.
      }
      let stale = false;
      if (info && Number.isInteger(info.pid) && info.pid > 0) {
        stale = !isPidAlive(info.pid);
      } else {
        try {
          stale = Date.now() - statSync(lock).mtimeMs > 30000;
        } catch {
          // Another process may have released the lock between EEXIST and stat.
        }
      }
      if (stale) {
        try {
          if (raw !== null && readFileSync(lock, 'utf8') === raw) unlinkSync(lock);
        } catch {
          // Someone else already cleaned it up; retry the exclusive create.
        }
        continue;
      }
      if (Date.now() - started > timeoutMs) {
        const busy = new Error('TAIHE_BUSY');
        busy.code = 'TAIHE_BUSY';
        throw busy;
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 25));
    }
  }
}

async function withLedgerLock(file, fn) {
  return withProcessQueue(file, async () => {
    const release = await acquireFileLock(file);
    try {
      return await fn();
    } finally {
      release();
    }
  });
}

function noSession(tool) {
  return {
    ok: false,
    error: 'TAIHE_NO_SESSION',
    text: `${tool} 未执行：当前调用没有 session id，无法定位 太和台账。`,
    missing: ['session'],
    invalid: [],
  };
}

function internalFailure(tool, err) {
  return {
    ok: false,
    error: 'TAIHE_INTERNAL_ERROR',
    text: `${tool} 未成功：${String(err?.message || err)}`,
    missing: [],
    invalid: [],
  };
}

function openFailure(tool, opened, action = '未执行') {
  if (opened.error === 'TAIHE_NO_SESSION') return noSession(tool);
  const extra = opened.detail ? `（${opened.detail}）` : '';
  if (opened.error === 'TAIHE_LEDGER_UNAVAILABLE') {
    return {
      ok: false,
      error: 'TAIHE_LEDGER_UNAVAILABLE',
      text: `${tool} ${action}：工作区台账目录与系统临时目录都不可写${extra}。`,
      missing: [],
      invalid: [],
    };
  }
  if (opened.error === 'TAIHE_NO_WORKSPACE') {
    return {
      ok: false,
      error: 'TAIHE_NO_WORKSPACE',
      text: `${tool} ${action}：当前会话没有可解析的工作目录，无法定位台账；没有写入任何文件。`,
      missing: ['workspace'],
      invalid: [],
    };
  }
  if (opened.error === 'TAIHE_LEDGER_READ_FAILED') {
    return {
      ok: false,
      error: 'TAIHE_LEDGER_READ_FAILED',
      text: `${tool} ${action}：台账文件不可读取或不是有效 太和台账${extra}；没有覆盖或重置原文件。`,
      missing: [],
      invalid: [],
      ...(opened.storage ? { ledgerPath: opened.storage.path, storage: publicStorage(opened.storage) } : {}),
    };
  }
  if (opened.error === 'TAIHE_LEDGER_CONFLICT') {
    return {
      ok: false,
      error: 'TAIHE_LEDGER_CONFLICT',
      text: `${tool} ${action}：工作区台账与临时回退台账无法比较或各自发生了不同写入，不能判断哪份权威${extra}。工具没有覆盖或合并任何一份；请先备份并人工核对两个文件，随后只保留正确的一份再重试。`,
      missing: [],
      invalid: [],
    };
  }
  if (opened.error === 'TAIHE_LEDGER_UNSAFE_PATH') {
    return {
      ok: false,
      error: 'TAIHE_LEDGER_UNSAFE_PATH',
      text: `${tool} ${action}：台账路径含符号链接/联接，或目标不是普通文件${extra}；拒绝读写，未改动任何文件。`,
      missing: [],
      invalid: [],
    };
  }
  return {
    ok: false,
    error: opened.error || 'TAIHE_UNKNOWN_ERROR',
    text: `${tool} ${action}：${opened.error || '未知错误'}${extra}。`,
    missing: [],
    invalid: [],
  };
}

export function ledgerFailure(tool, opened, action = '未执行') {
  return openFailure(tool, opened, action);
}

function writeFailure(tool, storage, err) {
  return {
    ok: false,
    error: 'TAIHE_LEDGER_WRITE_FAILED',
    text: `${tool} 未写入：台账原子写入失败（${String(err?.message || err)}）。`,
    missing: [],
    invalid: [],
    ledgerPath: storage.path,
    storage: publicStorage(storage),
  };
}

function busyFailure(tool) {
  return {
    ok: false,
    error: 'TAIHE_BUSY',
    text: `${tool} 未写入：台账正被其他写入占用，等待超时。若本次传了 requestId，请稍后用同一个 requestId 重试；否则先调用 weiyang_taihe{op:"status"} 确认未写入，再带新的唯一 requestId 重试。`,
    missing: [],
    invalid: [],
  };
}

export function makeStoragePaths(sessionId, workspace) {
  const stem = sessionFileStem(sessionId);
  return {
    primaryPath: join(workspace, '.dsh', 'taihe', 'sessions', `${stem}.json`),
    fallbackPath: fallbackFilePath(sessionId, workspace),
    lockPath: fallbackLockPath(sessionId, workspace),
  };
}

export function readLedgerReadOnly(sessionId, workspace) {
  let storage;
  try {
    storage = resolveStorageReadOnly(sessionId, workspace);
  } catch (err) {
    return { ok: false, ...classifyStorageError(err), storage: null };
  }
  try {
    const loaded = readLedger(storage.path, sessionId);
    return { ok: true, state: loaded.state, existed: loaded.existed, storage };
  } catch (err) {
    return { ok: false, error: 'TAIHE_LEDGER_READ_FAILED', detail: String(err?.message || err), storage };
  }
}

export async function runWrite({ sessionId, workspace, tool, applyAction, input, idPrefix = 'rec-' }) {
  try {
    if (!sessionId) return noSession(tool);
    if (!workspace) return openFailure(tool, { error: 'TAIHE_NO_WORKSPACE' });
    const prefixFor = (args) => (typeof idPrefix === 'function' ? idPrefix(args) : idPrefix);
    let probed;
    try {
      probed = probeState(sessionId, workspace);
    } catch (err) {
      return openFailure(tool, classifyStorageError(err));
    }
    const probe = applyAction(probed, input, {
      at: new Date().toISOString(),
      id: `${prefixFor(input)}probe`,
    });
    if (!probe.ok) return probe;

    const { lockPath } = makeStoragePaths(sessionId, workspace);
    try {
      mkdirSync(dirname(lockPath), { recursive: true });
    } catch (err) {
      return openFailure(tool, {
        error: 'TAIHE_LEDGER_UNAVAILABLE',
        detail: `无法创建会话锁目录：${String(err?.message || err)}`,
      });
    }

    return await withLedgerLock(lockPath, async () => {
      let resolved;
      try {
        resolved = { sessionId, storage: resolveStorage(sessionId, workspace) };
      } catch (err) {
        return openFailure(tool, classifyStorageError(err));
      }
      let loaded;
      try {
        loaded = readLedger(resolved.storage.path, sessionId);
      } catch (err) {
        return openFailure(tool, {
          error: 'TAIHE_LEDGER_READ_FAILED',
          detail: String(err?.message || err),
          storage: resolved.storage,
        });
      }
      const result = applyAction(loaded.state, input, {
        at: new Date().toISOString(),
        id: `${prefixFor(input)}${randomUUID()}`,
      });
      if (!result.ok) return result;
      if (!result.replayed) {
        if (Buffer.byteLength(`${JSON.stringify(result.state, null, 2)}\n`, 'utf8') > MAX_LEDGER_BYTES) {
          return {
            ok: false,
            error: 'TAIHE_LEDGER_TOO_LARGE',
            text: `${tool} 未写入：账本将超过 ${MAX_LEDGER_BYTES} 字节上限；本次没有改动原文件。请开新会话或归档后另建台账。`,
            missing: [],
            invalid: [],
            ledgerPath: resolved.storage.path,
            storage: publicStorage(resolved.storage),
          };
        }
        try {
          atomicWriteJson(resolved.storage.path, result.state);
        } catch (err) {
          return writeFailure(tool, resolved.storage, err);
        }
      }
      const storageLine = resolved.storage.fallback
        ? `存储提示：${resolved.storage.note}`
        : `台账：${resolved.storage.path}`;
      const { state: _state, ...publicResult } = result;
      return {
        ...publicResult,
        ok: true,
        text: `${result.text}\n${storageLine}`,
        ledgerPath: resolved.storage.path,
        storage: publicStorage(resolved.storage),
      };
    });
  } catch (err) {
    if (err?.code === 'TAIHE_BUSY' || err?.message === 'TAIHE_BUSY') return busyFailure(tool);
    return internalFailure(tool, err);
  }
}
