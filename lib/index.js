// DSH Host plugin for Weiyang: a workspace-shared inquiry ledger with a
// deterministic next-action controller, a compact check calculator, and no
// third-party runtime dependencies.
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  READ_ONLY_OPS,
  buildBriefView,
  buildMapView,
  buildNextView,
  buildStatusView,
  renderBrief,
  renderMap,
  renderNext,
  renderStatus,
} from './engine.js';
import { CHECK_OPS, CHECK_SCHEMAS, OP_NAMES, OP_SCHEMAS } from './schema.js';
import { validateSchema } from './validate.js';
import { assertSafeWorkspacePath, publicStorage, readLedger, readOnlyFailure, runWrite } from './store.js';
import { runCheck } from './check.js';
import { runVerify, VERIFY_OPS } from './taihe/verify/index.mjs';
import { compressGist } from './taihe/gist.js';
import {
  VERIFY_PLAN_MAX_BYTES,
  discoverProjectChecks,
  exampleVerificationPlan,
  renderProjectDiscovery,
  renderProjectGate,
  runVerificationPlan,
  runProjectGate,
  validateVerificationPlan,
  verifyMapView,
} from './verify/index.js';
import { executeMethod, METHOD_HABITS_TEXT, METHOD_INPUT_SCHEMA } from './method/index.js';

export const name = 'tool-weiyang';
export const inject = ['tools', 'workingDirectory'];

const ALL_CHECK_OPS = [...CHECK_OPS, ...VERIFY_OPS];

const TEXT_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    text: { type: 'string' },
    error: { type: 'string' },
    op: { type: 'string' },
    replayed: { type: 'boolean' },
    ledgerPath: { type: 'string' },
    storage: { type: 'object', additionalProperties: true },
    next: { type: 'object', additionalProperties: true },
    view: { type: 'object', additionalProperties: true },
    record: { type: 'object', additionalProperties: true },
    hypotheses: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
  required: ['ok', 'text'],
  additionalProperties: true,
};

const CHECK_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    text: { type: 'string' },
    error: { type: 'string' },
    op: { type: 'string' },
    v: { type: 'object', additionalProperties: true },
    jobs: { type: 'integer' },
    failed: { type: 'integer' },
    results: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
  required: ['ok', 'text'],
  additionalProperties: true,
};

const GIST_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    text: { type: 'string' },
    error: { type: 'string' },
    complete: { type: 'boolean' },
    gist: { type: 'string' },
    sourceHash: { type: 'string' },
    kept: { type: 'array', items: { type: 'object', additionalProperties: true } },
    droppedCritical: { type: 'array', items: { type: 'object', additionalProperties: true } },
    metrics: { type: 'object', additionalProperties: true },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['ok', 'text'],
  additionalProperties: true,
};

const VERIFY_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    text: { type: 'string' },
    error: { type: 'string' },
    op: { type: 'string' },
    status: { type: 'string' },
    report: { type: 'object', additionalProperties: true },
    discovery: { type: 'object', additionalProperties: true },
    gate: { type: 'object', additionalProperties: true },
    plan: { type: 'object', additionalProperties: true },
    view: { type: 'object', additionalProperties: true },
    errors: { type: 'array', items: { type: 'string' } },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['ok', 'text'],
  additionalProperties: true,
};

const METHOD_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    text: { type: 'string' },
    error: { type: 'string' },
    op: { type: 'string' },
    view: { type: 'object', additionalProperties: true },
    card: { type: 'object', additionalProperties: true },
    selection: { type: 'object', additionalProperties: true },
    brief: { type: 'object', additionalProperties: true },
    audit: { type: 'object', additionalProperties: true },
    errors: { type: 'array', items: { type: 'string' } },
  },
  required: ['ok', 'text'],
  additionalProperties: true,
};

const render = (_args, value) => [{ type: 'text', text: typeof value?.text === 'string' ? value.text : JSON.stringify(value, null, 2) }];

const WEYANG_PARAMETERS = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: [...OP_NAMES], description: '操作名；先调用 op="map" 查字段与闸门。' },
    args: { type: 'object', description: '该 op 的参数对象；写入可在 args 中带 requestId。', additionalProperties: true },
  },
  required: ['op'],
  additionalProperties: false,
};

const CHECK_PARAMETERS = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: [...ALL_CHECK_OPS], description: '单个核验 op；批量时改用 jobs。' },
    args: { type: 'object', description: '该核验 op 的参数对象。', additionalProperties: true },
    jobs: {
      type: 'array',
      maxItems: 50,
      description: '批量核验；每项 {op,args}，逐项返回 ok/err。',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string' },
          args: { type: 'object', additionalProperties: true },
        },
        required: ['op'],
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

const GIST_PARAMETERS = {
  type: 'object',
  properties: {
    text: { type: 'string', description: '要压缩的原文；最多 60000 字符。' },
    question: { type: 'string', description: '此刻要保留什么“意”；决定抽取显著性，最多 2000 字符。' },
    budget: { type: 'integer', description: 'gist 字符预算，40–4000；默认 320。' },
  },
  required: ['text', 'question'],
  additionalProperties: false,
};

const VERIFY_PARAMETERS = {
  type: 'object',
  properties: {
    op: {
      type: 'string',
      enum: ['map', 'validate', 'run', 'example', 'discover', 'gate'],
      description: 'map/example 只读；validate 校验计划；run 执行计划；discover 只读发现项目检查；gate 单次运行项目检查。',
    },
    plan: {
      type: 'object',
      description: '验证计划，字段见 weiyang_verify{op:"map"}；与 planPath 二选一。',
      additionalProperties: true,
    },
    planPath: {
      type: 'string',
      maxLength: 512,
      description: '工作区内计划 JSON 的相对或绝对路径；与 plan 二选一。',
    },
    cwd: {
      type: 'string',
      maxLength: 512,
      description: '运行目录（工作区内的相对路径）；默认为工作区。',
    },
    allowCommands: {
      type: 'boolean',
      description: '显式允许 kind=command 运行；默认 false，不会由计划自行授权。',
    },
    checks: {
      type: 'array',
      maxItems: 20,
      items: { type: 'string', maxLength: 80 },
      description: 'gate：discover 返回的检查 id；按顺序运行；不传且无 commands 时运行 suggested。',
    },
    commands: {
      type: 'array',
      maxItems: 20,
      items: { type: 'string', maxLength: 2000 },
      description: 'gate：显式 shell 命令；按顺序运行。',
    },
    timeoutMs: {
      type: 'integer',
      description: 'gate：每条命令的超时（100–600000）；默认 120000。',
    },
    variant: {
      type: 'string',
      enum: ['basic', 'numeric-repro'],
      description: 'example：basic（默认）或 numeric-repro（命令 stdout 精确哈希对账模板）。',
    },
  },
  required: ['op'],
  additionalProperties: false,
};

const WEYANG_DESCRIPTION = [
  '未央（Weiyang）探究内核：工作区级共享台账 + 主动下一步控制器 + 区间信念更新 + 预测校准 + 自造仪器登记。',
  'op ∈ map/status/campaign.open/campaign.update/hypothesis.add/hypothesis.update/probe.plan/probe.drop/probe.result/contest/decision/forge/forecast/forecast.resolve/cycle/next/brief/handoff。',
  '先调用 weiyang{op:"map"} 查字段、必填项和闸门。写入可在 args 里带 requestId 幂等重放。记录、校准、预算与信念都是调用者自报或条件计算，不是独立验证或真理裁决。',
].join('\n');

const CHECK_DESCRIPTION = [
  '未央自包含确定性核验（无状态、无网络；继承太和 0.9.0 全部核验）：单调用 {op,args} 或批量 {jobs:[{op,args}]}。',
  'op ∈ bayes:update/calibration:score；math:eval/stats/unit/int/hash/date；logic:check/logic:syllogism；cipher:substitution；cite:check；code:check；claim:gate；risk:audit；team:plan；inference:check；change:lens/diff。',
  'math:eval 精确算术；logic:check{given,assert} 给 VALID/INVALID 与反例；logic:syllogism{premises[2],conclusion,existentialImport?} 检查三个词项的直言三段论并给反模型；cipher:substitution 检查候选单表替换的内部一致性（不证明明文或历史破译）；cite:check 做覆盖/数字/最高级核对；claim:gate 缺项只能 INCONCLUSIVE；risk:audit 看均值/胜率/最差损失；team:plan 只是团队规模启发式；inference:check 只查比量形式。',
  'bayes:update 用区间先验×似然区间给后验区间与方向；calibration:score 算 Brier/基线/skill。这些只检查/演示给定输入下的算术与模型，不验证输入概率、证据或结论真实性。',
  'code:check 默认静态；run:true 或 vectors 会在当前 OS 用户下执行代码/子进程，无沙箱，只用于受信开发检查。',
].join('\n');

const GIST_DESCRIPTION = [
  '未央有据取意压缩（本地、无模型；继承太和 0.9.0）：按 question 从 text 抽取原句，在字符预算内优先保留规则、例外、条件、数量、否定与问题相关项。',
  '只选择、排序原句，不生成、不持久化；词面显著性是注意力的粗略代替，不是 transformer 注意力权重，也不验证道家修行。预算不足时 complete:false，并列出未保高优先单元。',
].join('\n');

const VERIFY_DESCRIPTION = [
  '未央自动验证运行器：把 frame/evidence/test/council/audit 方法论落成可执行计划。',
  'op ∈ map/validate/run/example/discover/gate。计划字段：version/name/claim/scope/criteria/evidence/checks/reviews；checks.kind ∈ check/pnp-lfp/pnp-circuit/command/custom。',
  'discover 只读发现项目检查：package.json scripts（test/lint/typecheck/build）、pytest、go test、cargo test；gate 单次运行选中的检查，返回紧凑 passed/failed/blocked 与失败 tail。gate 需 allowCommands:true，可用 checks/commands 选择。',
  '检查必须显式声明 expect 断言（path + equals/notEquals/exists/truthy/contains/matches/gte/lte/gt/lt/length/in/type）；证据支持 text/file 与 sha256；reviews 记录 approve/reject/abstain。',
  'command 检查结果含完整 stdout 的 stdoutSha256/stdoutBytes（不受 16 KiB 捕获截断）；example 支持 variant:"numeric-repro" 的复跑对账模板（断言 exitCode/stdout/stdoutSha256/stdoutBytes）。',
  '报告状态 passed/failed/blocked：required 项全部通过才 passed；任一 required 失败为 failed；命令未授权、审阅弃权或处理器缺失等未验证项为 blocked。',
  'command/gate 仅当顶层 allowCommands:true 才执行，以当前 OS 用户运行、无沙箱；计划本身不能自授权。passed 只表示声明的形式闸门或所列命令通过，不证明 claim 在计划外为真、代码正确或测试充分，也不验证审阅者独立或真实。',
].join('\n');

const METHOD_DESCRIPTION = [
  '未央识神哲学方法台：26 张方法卡（20 张历史方法卡 + 6 张本地研究实践卡：双实现复算、位编码审计、枚举全分布、有限与渐近、范围与蕴含、复核—更正闭环）→ 情境匹配 → 紧凑可操作语言 → 结构缺口审计。',
  'op ∈ map/explain/select/brief/audit。select/brief 需要 situation；audit 需要 claim，可带 scope/baseline/evidence/falsifier/alternatives/assumptions/unknowns/stopRule/failureModes/maintenance。',
  'brief 返回一句话、方法原语、先问、动作、守卫、下一步与已有工具落点；audit 只检查方法卡要求的结构字段是否写出，不判断内容真实性或充分性。',
  '方法卡是历史思想的设计性转译，不是原典校勘或真理裁决；关键词匹配不理解语义，可用 methods 显式覆盖。',
  METHOD_HABITS_TEXT,
].join('\n');

function normalizeInput(args) {
  return args && typeof args === 'object' && !Array.isArray(args) ? args : {};
}

function inputFailure(tool, message) {
  return { ok: false, error: 'WEIYANG_INVALID_INPUT', text: `${tool} 未执行：${message}` };
}

function validationFailure(tool, op, errors) {
  const missing = [];
  const invalid = [];
  for (const error of errors) {
    if (/: required$/.test(error)) missing.push(error.replace(/^[^.]*\./, '').replace(/: required$/, ''));
    else invalid.push(error);
  }
  const detail = `${missing.length ? `缺少字段：${missing.join(', ')}。` : ''}${invalid.length ? `无效字段：${invalid.join('；')}。` : ''}`;
  return {
    ok: false,
    error: 'WEIYANG_INVALID_INPUT',
    op,
    missing,
    invalid,
    text: `${tool} 未执行：op=${op} 输入不合规。${detail}可调用 weiyang{op:"map"} 查看字段。`,
  };
}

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
        // Fall through to the session header.
      }
    }
    const cwd = session?.header?.cwd;
    return typeof cwd === 'string' && cwd.trim() ? cwd.trim() : null;
  };
}

function findSecretLike(value, depth = 0) {
  if (depth > 12) return false;
  if (typeof value === 'string') {
    const variants = new Set([
      value,
      value.normalize('NFKC'),
      value.normalize('NFKC').replace(/[\p{Cf}\u2800]/gu, ''),
    ]);
    for (const text of variants) {
      if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(text)) return true;
      if (/(?:^|[^A-Za-z0-9])sk-[A-Za-z0-9_-]{10,}/.test(text)) return true;
      if (/(?:^|[^A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{20,}/.test(text)) return true;
      if (/(?:^|[^A-Za-z0-9])xox[baprs]-[A-Za-z0-9-]{10,}/.test(text)) return true;
      if (/AIza[0-9A-Za-z_-]{20,}/.test(text)) return true;
      if (/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.test(text)) return true;
      if (/AKIA[0-9A-Z]{16}/.test(text)) return true;
      if (/Bearer\s+[A-Za-z0-9._~+/-]{20,}=*/i.test(text)) return true;
      if (/(?:password|passwd)\s*[:=]\s*["']?\S{6,}/i.test(text)) return true;
      if (/(?:secret)\s*[:=]\s*["']?\S{8,}/i.test(text)) return true;
      if (/(?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|token)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}/i.test(text)) return true;
      if (/[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]+@/i.test(text)) return true;
    }
    return false;
  }
  if (Array.isArray(value)) return value.some((item) => findSecretLike(item, depth + 1));
  if (value && typeof value === 'object') return Object.values(value).some((item) => findSecretLike(item, depth + 1));
  return false;
}

function storageFields(workspace) {
  return { ledgerPath: publicStorage(workspace).path, storage: publicStorage(workspace) };
}

async function executeReadOnly(op, args, exec, workspaceOf) {
  const workspace = workspaceOf(exec);
  if (!workspace) {
    return { ok: false, error: 'WEIYANG_NO_WORKSPACE', text: `weiyang(${op}) 未读取：当前会话没有可解析的工作目录；没有写入任何文件。` };
  }
  const opened = readLedger(workspace);
  if (!opened.ok) return readOnlyFailure(opened, `weiyang(${op})`);
  const cid = args.campaignId || null;
  if (cid && !Object.hasOwn(opened.state.campaigns, cid)) {
    return { ok: false, error: 'WEIYANG_NOT_FOUND', text: `weiyang(${op}) 未读取：找不到 campaign ${cid}。` };
  }
  try {
    if (op === 'status') {
      const view = buildStatusView(opened.state, cid);
      return { ok: true, op, text: renderStatus(view), view, ...storageFields(workspace), readOnly: true };
    }
    if (op === 'next') {
      const view = buildNextView(opened.state, cid);
      return { ok: true, op, text: renderNext(view), view, ...storageFields(workspace), readOnly: true };
    }
    if (op === 'brief') {
      const view = buildBriefView(opened.state, cid);
      return { ok: true, op, text: renderBrief(view), view, ...storageFields(workspace), readOnly: true };
    }
  } catch (error) {
    // A syntactically valid but semantically malformed ledger must fail
    // closed, not crash the read view or be treated as an empty workspace.
    return {
      ok: false,
      error: 'WEIYANG_LEDGER_READ_FAILED',
      text: `weiyang(${op}) 未读取：工作区 ledger 结构异常，无法构建视图（${String(error?.message || error).slice(0, 160)}）；没有写入任何文件。`,
    };
  }
  return inputFailure('weiyang', `未知只读 op ${op}。`);
}

async function executeWeiyang(rawArgs, exec, workspaceOf) {
  const raw = normalizeInput(rawArgs);
  for (const key of Object.keys(raw)) {
    if (key !== 'op' && key !== 'args') return inputFailure('weiyang', `未知顶层字段 ${key}；只接受 op 与 args。`);
  }
  const op = raw.op;
  if (typeof op !== 'string' || !OP_NAMES.includes(op)) return inputFailure('weiyang', `无效 op。可用：${OP_NAMES.join(', ')}。`);
  const opArgs = raw.args === undefined ? {} : raw.args;
  if (opArgs === null || typeof opArgs !== 'object' || Array.isArray(opArgs)) return inputFailure('weiyang', 'args 必须是对象。');
  const errors = validateSchema(OP_SCHEMAS[op], opArgs, 'args');
  if (errors.length) return validationFailure('weiyang', op, errors);
  if (op === 'map') {
    const view = buildMapView();
    return { ok: true, op, format: 'text', text: renderMap(view), view };
  }
  if (READ_ONLY_OPS.includes(op)) return executeReadOnly(op, opArgs, exec, workspaceOf);

  const sessionId = sessionIdOf(exec);
  if (!sessionId) return { ok: false, error: 'WEIYANG_NO_SESSION', text: `weiyang(${op}) 未执行：当前调用没有 session id，无法记录归属。` };
  const workspace = workspaceOf(exec);
  if (!workspace) return { ok: false, error: 'WEIYANG_NO_WORKSPACE', text: `weiyang(${op}) 未执行：当前会话没有可解析的工作目录；没有写入任何文件。` };
  if (findSecretLike(opArgs)) {
    return { ok: false, error: 'WEIYANG_SENSITIVE_INPUT', text: `weiyang(${op}) 未执行：输入命中凭据/密钥形态，拒绝写入且不回显原文。` };
  }
  const { requestId, ...cleanArgs } = opArgs;
  const result = runWrite({ op, args: cleanArgs, requestId, workspace, sessionId, now: Date.now() });
  if (!result.ok) {
    return {
      ...result,
      op,
      text: `weiyang(${op}) 未执行：${result.message || result.error}${result.error ? ` [${result.error}]` : ''}`,
    };
  }
  const lines = [`未央已记录 ${op}：${result.id}${result.replayed ? '（幂等重放，未新增）' : ''}`];
  if (op === 'campaign.open' && Array.isArray(result.hypotheses)) lines.push(`初始假设 ${result.hypotheses.length} 条：${result.hypotheses.map((hyp) => hyp.role).join(' / ')}。`);
  if (result.update) lines.push(`信念更新：${result.update.prior.lo}–${result.update.prior.hi} → ${result.update.posterior.lo}–${result.update.posterior.hi}（${result.update.direction}）。`);
  if (op === 'forecast.resolve' && result.record) lines.push(`结算 Brier=${result.record.brier}。`);
  if (result.next) lines.push('', renderNext(result.next));
  return {
    ...result,
    op,
    ...storageFields(workspace),
    text: lines.join('\n'),
  };
}

async function executeCheck(rawArgs) {
  const raw = normalizeInput(rawArgs);
  for (const key of Object.keys(raw)) {
    if (key !== 'op' && key !== 'args' && key !== 'jobs') return inputFailure('weiyang_check', `未知字段 ${key}；只接受 op/args 或 jobs。`);
  }
  const jobs = Array.isArray(raw.jobs) ? raw.jobs : null;
  if (jobs) {
    if (raw.op !== undefined || raw.args !== undefined) return inputFailure('weiyang_check', 'jobs 与 op/args 不能同时提供。');
    if (jobs.length === 0 || jobs.length > 50) return inputFailure('weiyang_check', 'jobs 必须为 1–50 项。');
    const results = [];
    for (let index = 0; index < jobs.length; index += 1) {
      const job = jobs[index];
      if (!job || typeof job !== 'object' || Array.isArray(job)) {
        results.push({ i: index, op: null, ok: false, err: 'job must be {op,args}' });
        continue;
      }
      const jobOp = String(job.op || '');
      const jobArgs = job.args && typeof job.args === 'object' && !Array.isArray(job.args) ? job.args : {};
      try {
        if (CHECK_OPS.includes(jobOp)) {
          results.push({ i: index, op: jobOp, ok: true, v: runCheck(jobOp, jobArgs) });
        } else if (VERIFY_OPS.includes(jobOp)) {
          results.push({ i: index, op: jobOp, ok: true, v: await runVerify(jobOp, jobArgs) });
        } else {
          results.push({ i: index, op: jobOp, ok: false, err: 'invalid op: ' + jobOp });
        }
      } catch (error) {
        results.push({ i: index, op: jobOp, ok: false, err: String(error?.message || error) });
      }
    }
    const failed = results.filter((entry) => !entry.ok).length;
    const out = { ok: failed === 0, jobs: jobs.length, failed, results };
    return { ...out, text: JSON.stringify(out) };
  }
  const op = raw.op;
  if (typeof op !== 'string' || !ALL_CHECK_OPS.includes(op)) return inputFailure('weiyang_check', `无效 op。可用：${ALL_CHECK_OPS.join(', ')}。`);
  const opArgs = raw.args === undefined ? {} : raw.args;
  if (opArgs === null || typeof opArgs !== 'object' || Array.isArray(opArgs)) return inputFailure('weiyang_check', 'args 必须是对象。');
  if (VERIFY_OPS.includes(op)) {
    try {
      const value = await runVerify(op, opArgs);
      return { ok: true, op, v: value, text: JSON.stringify(value) };
    } catch (error) {
      return { ok: false, op, error: 'WEIYANG_CHECK_FAILED', text: `weiyang_check 未通过：${String(error?.message || error)}` };
    }
  }
  const errors = validateSchema(CHECK_SCHEMAS[op], opArgs, 'args');
  if (errors.length) return validationFailure('weiyang_check', op, errors);
  try {
    const value = runCheck(op, opArgs);
    return { ok: true, op, v: value, text: JSON.stringify(value, null, 2) };
  } catch (error) {
    return { ok: false, op, error: 'WEIYANG_CHECK_FAILED', text: `weiyang_check 未通过：${String(error?.message || error)}` };
  }
}

async function executeVerify(rawArgs, exec, workspaceOf) {
  const raw = normalizeInput(rawArgs);
  for (const key of Object.keys(raw)) {
    if (!['op', 'plan', 'planPath', 'cwd', 'allowCommands', 'checks', 'commands', 'timeoutMs', 'variant'].includes(key)) {
      return inputFailure('weiyang_verify', `未知字段 ${key}；只接受 op/plan/planPath/cwd/allowCommands/checks/commands/timeoutMs/variant。`);
    }
  }
  const op = raw.op;
  if (!['map', 'validate', 'run', 'example', 'discover', 'gate'].includes(op)) {
    return inputFailure('weiyang_verify', '无效 op。可用：map, validate, run, example, discover, gate。');
  }
  if (raw.plan !== undefined && raw.planPath !== undefined) {
    return inputFailure('weiyang_verify', 'plan 与 planPath 不能同时提供。');
  }
  if (raw.plan !== undefined && (raw.plan === null || typeof raw.plan !== 'object' || Array.isArray(raw.plan))) {
    return inputFailure('weiyang_verify', 'plan 必须是对象。');
  }
  if (raw.planPath !== undefined && (typeof raw.planPath !== 'string' || !raw.planPath.trim())) {
    return inputFailure('weiyang_verify', 'planPath 必须是非空字符串。');
  }
  if (raw.cwd !== undefined && (typeof raw.cwd !== 'string' || !raw.cwd.trim())) {
    return inputFailure('weiyang_verify', 'cwd 必须是非空字符串。');
  }
  if (raw.allowCommands !== undefined && typeof raw.allowCommands !== 'boolean') {
    return inputFailure('weiyang_verify', 'allowCommands 必须是 boolean。');
  }
  if (raw.checks !== undefined) {
    if (!Array.isArray(raw.checks) || raw.checks.length === 0 || raw.checks.length > 20) {
      return inputFailure('weiyang_verify', 'checks 必须为 1–20 个检查 id。');
    }
    if (raw.checks.some((id) => typeof id !== 'string' || !id.trim() || id.length > 80)) {
      return inputFailure('weiyang_verify', 'checks 每项必须是非空字符串（≤80 字符）。');
    }
  }
  if (raw.commands !== undefined) {
    if (!Array.isArray(raw.commands) || raw.commands.length === 0 || raw.commands.length > 20) {
      return inputFailure('weiyang_verify', 'commands 必须为 1–20 条命令。');
    }
    if (raw.commands.some((command) => typeof command !== 'string' || !command.trim() || command.length > 2000)) {
      return inputFailure('weiyang_verify', 'commands 每项必须是非空字符串（≤2000 字符）。');
    }
  }
  if (raw.timeoutMs !== undefined && (!Number.isInteger(raw.timeoutMs) || raw.timeoutMs < 100 || raw.timeoutMs > 600000)) {
    return inputFailure('weiyang_verify', 'timeoutMs 必须是 100–600000 的整数。');
  }
  if (raw.variant !== undefined) {
    if (op !== 'example') return inputFailure('weiyang_verify', 'variant 仅用于 example。');
    if (!['basic', 'numeric-repro'].includes(raw.variant)) {
      return inputFailure('weiyang_verify', 'variant 必须是 basic 或 numeric-repro。');
    }
  }
  if (op === 'discover' && (raw.plan !== undefined || raw.planPath !== undefined || raw.checks !== undefined || raw.commands !== undefined || raw.timeoutMs !== undefined)) {
    return inputFailure('weiyang_verify', 'discover 只接受 op/cwd/allowCommands；不执行命令，不需要 checks/commands/timeoutMs。');
  }
  if (op === 'gate' && (raw.plan !== undefined || raw.planPath !== undefined)) {
    return inputFailure('weiyang_verify', 'gate 不接受 plan/planPath；请用 checks/commands 或自动 discovered suggested。');
  }
  if (op !== 'gate' && (raw.checks !== undefined || raw.commands !== undefined || raw.timeoutMs !== undefined)) {
    return inputFailure('weiyang_verify', 'checks/commands/timeoutMs 仅用于 gate。');
  }
  if (op === 'map') {
    const view = verifyMapView();
    return { ok: true, op, view, text: JSON.stringify(view, null, 2) };
  }
  if (op === 'example') {
    const plan = exampleVerificationPlan(raw.variant || 'basic');
    return { ok: true, op, plan, text: JSON.stringify(plan, null, 2) };
  }
  if (op === 'discover' || op === 'gate') {
    const workspace = workspaceOf(exec);
    if (!workspace) {
      return {
        ok: false,
        error: 'WEIYANG_NO_WORKSPACE',
        op,
        text: `weiyang_verify(${op}) 未执行：当前会话没有可解析的工作目录；没有写入任何文件。`,
      };
    }
    const root = resolve(workspace);
    let baseCwd = raw.cwd === undefined ? root : resolve(workspace, raw.cwd);
    try {
      if (baseCwd !== root) assertSafeWorkspacePath(workspace, baseCwd);
      if (!statSync(baseCwd).isDirectory()) throw new Error('不是目录');
    } catch (error) {
      return {
        ok: false,
        error: 'WEIYANG_VERIFY_UNSAFE_PATH',
        op,
        text: `weiyang_verify(${op}) 未执行：cwd 越出工作区、是符号链接或不是目录（${String(error?.message || error).slice(0, 160)}）。`,
      };
    }
    const discovery = discoverProjectChecks(baseCwd);
    if (discovery.error) {
      return {
        ok: false,
        op,
        error: 'WEIYANG_GATE_DISCOVERY_FAILED',
        text: `weiyang_verify(${op}) 未完成：项目标记无法解析（${String(discovery.error).slice(0, 160)}）。`,
      };
    }
    if (op === 'discover') {
      return {
        ok: true,
        op,
        status: 'discovered',
        discovery,
        text: renderProjectDiscovery(discovery),
      };
    }
    const gate = await runProjectGate({
      baseCwd,
      discovery,
      checks: raw.checks,
      commands: raw.commands,
      allowCommands: raw.allowCommands === true,
      timeoutMs: raw.timeoutMs === undefined ? 120000 : raw.timeoutMs,
    });
    return {
      ...gate,
      ok: gate.ok,
      op,
      status: gate.status,
      discovery,
      gate,
      text: renderProjectGate(gate),
    };
  }

  const workspace = workspaceOf(exec);
  let plan = raw.plan;
  if (plan === undefined) {
    if (!workspace) {
      return {
        ok: false,
        error: 'WEIYANG_NO_WORKSPACE',
        op,
        text: `weiyang_verify(${op}) 未执行：当前会话没有可解析的工作目录，无法读取 planPath；没有写入任何文件。`,
      };
    }
    let planFile;
    try {
      planFile = resolve(workspace, raw.planPath);
      assertSafeWorkspacePath(workspace, planFile, { expectFile: true });
    } catch (error) {
      return {
        ok: false,
        error: 'WEIYANG_VERIFY_UNSAFE_PATH',
        op,
        text: `weiyang_verify(${op}) 未读取：计划路径越出工作区、是符号链接或不是普通文件（${String(error?.message || error).slice(0, 160)}）。`,
      };
    }
    try {
      const stat = statSync(planFile);
      if (!stat.isFile()) throw new Error('计划路径不是普通文件');
      if (stat.size > VERIFY_PLAN_MAX_BYTES) throw new Error(`计划超过 ${VERIFY_PLAN_MAX_BYTES} 字节`);
      plan = JSON.parse(readFileSync(planFile, 'utf8'));
    } catch (error) {
      return {
        ok: false,
        error: 'WEIYANG_VERIFY_PLAN_READ_FAILED',
        op,
        text: `weiyang_verify(${op}) 未读取：计划文件缺失、过大、损坏或不是 JSON（${String(error?.message || error).slice(0, 160)}）。`,
      };
    }
  }

  let root;
  let baseCwd;
  if (workspace) {
    root = resolve(workspace);
    baseCwd = raw.cwd === undefined ? root : resolve(workspace, raw.cwd);
    try {
      if (baseCwd !== root) assertSafeWorkspacePath(workspace, baseCwd);
      if (!statSync(baseCwd).isDirectory()) throw new Error('不是目录');
    } catch (error) {
      return {
        ok: false,
        error: 'WEIYANG_VERIFY_UNSAFE_PATH',
        op,
        text: `weiyang_verify(${op}) 未执行：cwd 越出工作区、是符号链接或不是目录（${String(error?.message || error).slice(0, 160)}）。`,
      };
    }
  } else {
    if (raw.cwd !== undefined) {
      return inputFailure('weiyang_verify', '没有可解析工作区时不能指定 cwd。');
    }
    baseCwd = process.cwd();
  }

  if (op === 'validate') {
    const result = validateVerificationPlan(plan);
    return {
      ok: result.ok,
      op,
      errors: result.errors,
      warnings: result.warnings,
      text: JSON.stringify(result, null, 2),
    };
  }

  try {
    const report = await runVerificationPlan(plan, {
      cwd: baseCwd,
      ...(root ? { root } : {}),
      allowCommands: raw.allowCommands === true,
    });
    return {
      ok: report.ok,
      op,
      status: report.status,
      report,
      text: JSON.stringify(report, null, 2),
    };
  } catch (error) {
    if (error?.code === 'WEIYANG_VERIFY_INVALID_PLAN') {
      return {
        ok: false,
        op,
        error: error.code,
        errors: error.details,
        text: JSON.stringify({ ok: false, error: error.code, errors: error.details }, null, 2),
      };
    }
    return {
      ok: false,
      op,
      error: 'WEIYANG_VERIFY_FAILED',
      text: `weiyang_verify(${op}) 未执行：${String(error?.message || error).slice(0, 240)}`,
    };
  }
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
      name: 'weiyang',
      description: WEYANG_DESCRIPTION,
      parameters: WEYANG_PARAMETERS,
      isConcurrencySafe: (args) => READ_ONLY_OPS.includes(args?.op),
      execute: (args, exec) => executeWeiyang(args, exec, workspaceOf),
    },
    {
      name: 'weiyang_check',
      description: CHECK_DESCRIPTION,
      parameters: CHECK_PARAMETERS,
      isConcurrencySafe: () => true,
      execute: (args) => executeCheck(args),
    },
    {
      name: 'weiyang_gist',
      description: GIST_DESCRIPTION,
      parameters: GIST_PARAMETERS,
      isConcurrencySafe: () => true,
      execute: (args) => compressGist(args),
    },
    {
      name: 'weiyang_verify',
      description: VERIFY_DESCRIPTION,
      parameters: VERIFY_PARAMETERS,
      isConcurrencySafe: (args) => !(['run', 'gate'].includes(args?.op) && args?.allowCommands === true),
      execute: (args, exec) => executeVerify(args, exec, workspaceOf),
    },
    {
      name: 'weiyang_method',
      description: METHOD_DESCRIPTION,
      parameters: METHOD_INPUT_SCHEMA,
      isConcurrencySafe: () => true,
      execute: (args) => executeMethod(args),
    },
  ];

  const disposers = [];
  try {
    for (const definition of definitions) {
      const dispose = ctx.tools.register({
        ...definition,
        host: 'bound',
        output: {
          schema: definition.name === 'weiyang_check'
            ? CHECK_OUTPUT
            : definition.name === 'weiyang_gist'
              ? GIST_OUTPUT
              : definition.name === 'weiyang_verify'
                ? VERIFY_OUTPUT
                : definition.name === 'weiyang_method'
                  ? METHOD_OUTPUT
                  : TEXT_OUTPUT,
          render,
        },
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
