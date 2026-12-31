// Public programmatic API for Weiyang verification plans.
export {
  ALL_CHECK_OPS,
  VERIFY_PLAN_VERSION,
  VERIFY_PLAN_MAX_BYTES,
  VerificationPlanError,
  validateVerificationPlan,
  exampleVerificationPlan,
} from './plan.js';
export {
  ASSERTION_OPERATORS,
  parseValuePath,
  getValueAtPath,
  evaluateAssertions,
} from './assertions.js';
export {
  VERIFY_EXIT_CODES,
  runVerificationPlan,
} from './runner.js';
export {
  DEFAULT_GATE_TIMEOUT_MS,
  discoverProjectChecks,
  renderProjectDiscovery,
  renderProjectGate,
  runProjectGate,
} from './project.js';

export function verifyMapView() {
  return {
    tool: 'weiyang_verify',
    version: 1,
    purpose: '把 frame/evidence/test/council/audit 方法论执行为可复算的验证计划：检查必须显式声明断言，证据必须可哈希，审阅和关闭条件有形式闸门。',
    operations: ['map', 'validate', 'run', 'example', 'discover', 'gate'],
    exampleVariants: {
      basic: '基础示例：确定性 check、pnp-lfp、pnp-circuit 与证据哈希。',
      'numeric-repro': '复跑对账示例：command 检查断言 exitCode、stdout、stdoutSha256、stdoutBytes；需要 allowCommands:true。',
    },
    planFields: {
      version: '1',
      name: '计划名（必填）',
      claim: '待验证的有限主张（必填）',
      scope: '范围与不声称什么（可选）',
      criteria: '验收判据数组：{id, statement, checks:[checkId], required?}',
      evidence: '证据数组：{id, type:"file"|"text", path?|text?, sha256?, required?}',
      checks: '检查数组：{id, kind, ...kind 字段, expect, required?}',
      reviews: '审阅/批准数组：{id, reviewer, role?, decision:"approve"|"reject"|"abstain", statement, required?}',
    },
    checkKinds: {
      check: '调用 weiyang_check 的 19 个确定性 op：{kind:"check", op, args, expect}',
      'pnp-lfp': '有限模型正 Datalog：{kind:"pnp-lfp", args, expect}',
      'pnp-circuit': 'NAND/ANF/矩阵实验：{kind:"pnp-circuit", args, expect}',
      command: '运行命令：{kind:"command", command, cwd?, timeoutMs?, expect?}；只有 allowCommands:true 才执行，无沙箱。结果含 exitCode/timedOut/stdout/stderr/stdoutSha256/stderrSha256/stdoutBytes/stderrBytes/stdoutTruncated/stderrTruncated；stdoutSha256 对完整输出字节取 sha256（不受 16 KiB 截断影响），可加 {path:"stdoutSha256", equals:"..."} 断言做复跑对账',
      custom: 'Node API 自定义处理器：{kind:"custom", handler, args?, expect}；CLI/DSH 无处理器时 blocked',
    },
    projectGate: {
      discover: '只读发现当前 cwd 的项目类型和建议命令：package.json scripts（test/lint/typecheck/build）、pytest、go test、cargo test；不执行命令。',
      gate: '单次运行选中的项目检查：checks 取 discover 的 id；commands 为显式 shell 命令；都不传时运行发现的 suggested（Node 优先 test）。必须 allowCommands:true。',
      fields: ['checks?', 'commands?', 'cwd?', 'timeoutMs?', 'allowCommands'],
      output: 'status=passed/failed/blocked；逐项 exitCode、timedOut、durationMs 和失败 tail；默认不返回通过项输出。',
      boundaries: [
        'gate 只运行项目已有检查命令；PASS 只表示这些命令在超时前退出 0，不证明测试充分、代码正确或环境安全。',
        '命令以当前 OS 用户运行、无沙箱；allowCommands:true 是显式许可，不会由 discover 或项目配置自行授权。',
        'discover 只读取项目标记与 package.json 脚本名，不读取环境变量、不联网、不执行命令。',
      ],
    },
    assertions: {
      path: 'JSON 值路径：value.ok、queryResult.holds、$.items[0].id',
      operators: [
        'equals', 'notEquals', 'exists', 'truthy', 'contains', 'matches',
        'gte', 'lte', 'gt', 'lt', 'length', 'in', 'type',
      ],
    },
    statuses: {
      passed: '所有 required 检查、判据、证据和审阅通过',
      failed: '至少一个 required 检查/判据/证据/审阅失败',
      blocked: '没有 required 失败，但至少一个 required 项被阻塞（如命令未授权、审阅弃权、处理器缺失）',
    },
    exitCodes: { passed: 0, failed: 1, blocked: 2, invalid: 3 },
    boundaries: [
      'passed 只表示计划声明的形式闸门通过，不证明 claim 在计划外为真，也不验证审阅者独立或真实。',
      '命令和 code:check run:true 以当前 OS 用户执行、无沙箱；计划中的命令不会自行授权运行。',
      'command 的 stdoutSha256 固定的是输出字节，不证明脚本逻辑、数值来源或复现环境；同一哈希只表示两次输出相同。',
      'project gate 是轻量命令闸门，不替代计划式验证；PASS 只覆盖列出的命令。',
      '证据哈希只核对字节一致性；文本、概率、人为判断和外部来源真实性不在工具验证范围。',
    ],
  };
}
