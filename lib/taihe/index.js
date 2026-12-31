// DSH Host plugin: Weiyang's self-contained Taihe-compatible ledger.
//
// This is the original Taihe 0.9.0 domain/path tool, vendored inside Weiyang so
// that deleting the Taihe plugin no longer removes these capabilities. The tool
// is renamed `weiyang_taihe` to avoid colliding with a still-installed Taihe.
// Its session ledger keeps the original `.dsh/taihe/sessions` path so old
// Taihe records remain reachable from the corresponding session.
import {
  OP_NAMES,
  applyOp,
  buildPathStatusView,
  buildStatusView,
  mapView,
  renderMap,
  renderPathStatus,
  renderStatus,
  sessionFileStem,
} from './engine.js';
import { validateOpInput } from './schemas.js';
import { ledgerFailure, publicStorage, readLedgerReadOnly, runWrite } from './store.js';

export const name = 'tool-weiyang-taihe';
export const inject = ['tools', 'workingDirectory'];
export { sessionFileStem };

const TOOL = 'weiyang_taihe';

const OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    text: { type: 'string' },
    error: { type: 'string' },
    op: { type: 'string' },
    replayed: { type: 'boolean' },
    ledgerPath: { type: 'string' },
    storage: { type: 'object', additionalProperties: true },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['ok', 'text'],
  additionalProperties: true,
};

const render = (_args, value) => {
  let text = typeof value?.text === 'string' ? value.text : JSON.stringify(value, null, 2);
  if (value && value.ok === false && typeof value.error === 'string' && !text.includes(value.error)) {
    text = `${text}\n[错误码：${value.error}]`;
  }
  return [{ type: 'text', text }];
};

const PARAMETERS = {
  type: 'object',
  properties: {
    op: {
      type: 'string',
      enum: [...OP_NAMES],
      description: '操作名；先用 op="map" 查每个 op 的字段与闸门。',
    },
    args: {
      type: 'object',
      description: '该 op 的参数对象；字段与条件由 op 决定，详见 weiyang_taihe{op:"map"}。',
      additionalProperties: true,
    },
  },
  required: ['op'],
  additionalProperties: false,
};

const DESCRIPTION = [
  '未央·太和兼容台账（自包含，不依赖太和插件）：原太和 0.9.0 的 20 个领域/流程 ops。',
  'op ∈ map/status/frame/evidence/test/council/clarify/incident/archive/design/reflect/act.plan/act.review/path.open/path.observe/path.propose/path.audit/path.handoff/path.close/path.status。',
  '先调用 weiyang_taihe{op:"map"} 查每个 op 的字段、必填项与闸门；args 是该 op 的参数对象。写调用可带 requestId 幂等。',
  'status/path.status 接受可选 legacySessionId，只读另一个旧太和会话的台账；卸载太和后即使旧会话无法恢复，也可在新未央会话中显式按旧 session id 读取（只读，不写入旧会话）。',
  '记录仍是会话级台账，原路径 .dsh/taihe/sessions 保留以维持旧记录可达性；与未央工作区探究台账 .dsh/weiyang/ledger.json 分开。所有记录与 PASS 都是自报形式判定，未独立验证；不联网、不检索。',
].join('\n');

function sessionIdOf(exec) {
  const agent = exec?.agent;
  const id = agent?.session?.id ?? agent?.id;
  return id === undefined || id === null || !String(id).trim() ? null : String(id);
}

function makeWorkspaceResolver(capturedWorkingDirectory) {
  return function workspaceOf(exec) {
    const session = exec?.agent?.session;
    if (capturedWorkingDirectory && typeof capturedWorkingDirectory.get === 'function' && session) {
      try {
        const current = capturedWorkingDirectory.get(session);
        if (typeof current === 'string' && current.trim()) return current.trim();
      } catch {
        // Fall through to the session header when the live service cannot resolve it.
      }
    }
    const cwd = session?.header?.cwd;
    return typeof cwd === 'string' && cwd.trim() ? cwd.trim() : null;
  };
}

function normalizeInput(args) {
  return args && typeof args === 'object' && !Array.isArray(args) ? args : {};
}

function inputFailure(message) {
  return { ok: false, error: 'TAIHE_INVALID_INPUT', text: `${TOOL} 未执行：${message}`, missing: [], invalid: [message] };
}

function opValidationFailure(op, errors) {
  const missing = [];
  const invalid = [];
  for (const error of errors) {
    if (/: required$/.test(error)) missing.push(error.replace(/^[^.]*\./, '').replace(/: required$/, ''));
    else invalid.push(error);
  }
  return {
    ok: false,
    error: 'TAIHE_INVALID_INPUT',
    op,
    text: `${TOOL} 未执行：op=${op} 输入不合规。${missing.length ? `缺少字段：${missing.join(', ')}。` : ''}${invalid.length ? `无效字段：${invalid.join('；')}。` : ''}可调用 weiyang_taihe{op:"map"} 查看字段。`,
    missing,
    invalid,
  };
}

async function executeReadOnly(op, input, exec, workspaceOf) {
  const sessionId = sessionIdOf(exec);
  if (!sessionId) {
    return { ok: false, error: 'TAIHE_NO_SESSION', text: `${TOOL}(${op}) 未读取：当前调用没有 session id，无法定位台账。`, missing: ['session'], invalid: [] };
  }
  const workspace = workspaceOf(exec);
  if (!workspace) {
    return { ok: false, error: 'TAIHE_NO_WORKSPACE', text: `${TOOL}(${op}) 未读取：当前会话没有可解析的工作目录，无法定位台账；没有写入任何文件。`, missing: ['workspace'], invalid: [] };
  }
  const legacySessionId = typeof input.legacySessionId === 'string' && input.legacySessionId.length > 0 ? input.legacySessionId : null;
  const opened = readLedgerReadOnly(legacySessionId || sessionId, workspace);
  if (!opened.ok) return ledgerFailure(`${TOOL}(${op})`, opened, '未读取');
  if (legacySessionId && opened.existed === false) {
    return {
      ok: false,
      error: 'TAIHE_LEGACY_NOT_FOUND',
      text: `${TOOL}(${op}) 未读取：当前工作区找不到 legacySessionId=${legacySessionId} 的旧太和台账；没有写入任何文件。`,
      missing: [],
      invalid: [],
      legacySessionId,
    };
  }
  const legacyFields = legacySessionId ? { legacySessionId, readOnlyLegacy: true } : {};
  const format = input.format === undefined ? 'text' : input.format;
  if (op === 'path.status' || (op === 'status' && input.subject && !input.caseId)) {
    const subject = input.subject || null;
    const view = buildPathStatusView(opened.state, subject);
    if (subject && !view.selectedPath) {
      return {
        ok: false,
        error: 'TAIHE_SUBJECT_NOT_FOUND',
        text: `${TOOL}(${op}) 未读取：当前会话找不到 subject=${subject}；不会创建目录或空台账。`,
        missing: [],
        invalid: [],
        ledgerPath: opened.storage.path,
        storage: publicStorage(opened.storage),
      };
    }
    return {
      ok: true,
      op,
      format,
      text: format === 'json' ? JSON.stringify(view, null, 2) : renderPathStatus(view, subject),
      view,
      ...(subject ? { selectedSubject: subject } : {}),
      ...legacyFields,
      ledgerPath: opened.storage.path,
      storage: publicStorage(opened.storage),
    };
  }
  const view = buildStatusView(opened.state, { caseId: input.caseId || null, subject: input.subject || null });
  if (input.caseId && !view.selectedCase) {
    return {
      ok: false,
      error: 'TAIHE_CASE_NOT_FOUND',
      text: `${TOOL}(${op}) 未读取：当前会话找不到案卷 ${input.caseId}；不会创建目录或空台账。`,
      missing: [],
      invalid: [],
      ledgerPath: opened.storage.path,
      storage: publicStorage(opened.storage),
    };
  }
  if (input.subject && !view.selectedPath) {
    return {
      ok: false,
      error: 'TAIHE_SUBJECT_NOT_FOUND',
      text: `${TOOL}(${op}) 未读取：当前会话找不到 subject=${input.subject}；不会创建目录或空台账。`,
      missing: [],
      invalid: [],
      ledgerPath: opened.storage.path,
      storage: publicStorage(opened.storage),
    };
  }
  return {
    ok: true,
    op,
    format,
    text: renderStatus(view, format),
    view,
    ...(input.caseId ? { selectedCaseId: input.caseId } : {}),
    ...(input.subject ? { selectedSubject: input.subject } : {}),
    ...legacyFields,
    ledgerPath: opened.storage.path,
    storage: publicStorage(opened.storage),
  };
}

const ID_PREFIX = {
  frame: 'case-',
  evidence: 'ev-',
  test: 'test-',
  council: 'council-',
  clarify: 'clarify-',
  incident: 'incident-',
  archive: 'archive-',
  design: 'design-',
  reflect: 'ref-',
  'act.plan': 'plan-',
  'act.review': 'review-',
  'path.open': 'field-',
  'path.observe': 'obs-',
  'path.propose': 'prop-',
  'path.audit': 'aud-',
  'path.handoff': 'ho-',
  'path.close': 'close-',
};

async function executeCompat(args, exec, workspaceOf) {
  const raw = normalizeInput(args);
  for (const key of Object.keys(raw)) {
    if (key !== 'op' && key !== 'args') return inputFailure(`未知顶层字段 ${key}；只接受 op 与 args。`);
  }
  const op = raw.op;
  if (typeof op !== 'string' || !OP_NAMES.includes(op)) {
    return inputFailure(`无效 op。可用：${OP_NAMES.join(', ')}。`);
  }
  const opArgs = raw.args === undefined ? {} : raw.args;
  if (opArgs === null || typeof opArgs !== 'object' || Array.isArray(opArgs)) return inputFailure('args 必须是对象。');
  const validated = validateOpInput(op, opArgs);
  if (!validated.ok) return opValidationFailure(op, validated.errors);
  if (op === 'map') {
    const view = mapView();
    return { ok: true, op, format: 'text', text: renderMap(view), view };
  }
  if (op === 'status' || op === 'path.status') return executeReadOnly(op, opArgs, exec, workspaceOf);
  const sessionId = sessionIdOf(exec);
  const workspace = workspaceOf(exec);
  const idPrefix = ID_PREFIX[op] || 'rec-';
  return runWrite({
    sessionId,
    workspace,
    tool: `${TOOL}(${op})`,
    applyAction: (state, input, opts) => applyOp(state, op, input, opts),
    input: opArgs,
    idPrefix,
  });
}

export function apply(ctx, _config = {}) {
  let capturedWorkingDirectory = null;
  if (ctx && typeof ctx.get === 'function') {
    try {
      capturedWorkingDirectory = ctx.get('workingDirectory') || null;
    } catch {
      capturedWorkingDirectory = null;
    }
  }
  if (!capturedWorkingDirectory && ctx && ctx.workingDirectory) capturedWorkingDirectory = ctx.workingDirectory;
  const workspaceOf = makeWorkspaceResolver(capturedWorkingDirectory);
  const dispose = ctx.tools.register({
    name: TOOL,
    description: DESCRIPTION,
    parameters: PARAMETERS,
    isConcurrencySafe: (args) => ['map', 'status', 'path.status'].includes(args?.op),
    execute: (args, exec) => executeCompat(args, exec, workspaceOf),
    host: 'bound',
    output: { schema: OUTPUT, render },
  });
  return typeof dispose === 'function' ? dispose : () => {};
}
