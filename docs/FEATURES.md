# 未央识神功能说明

适用范围：`@dsm93721/dsh-weiyang-engineering@0.14.0`。

## 1. 工具

### `weiyang`（18 ops）

`map` / `status` / `next` / `brief` 为只读；`campaign.open`、`campaign.update`、`hypothesis.add`、`hypothesis.update`、`probe.plan`、`probe.drop`、`probe.result`、`contest`、`decision`、`forge`、`forecast`、`forecast.resolve`、`cycle`、`handoff` 为写入。

- 台账位于 `<workspace>/.dsh/weiyang/ledger.json`，同工作区跨会话共享；写入使用锁、原子替换、幂等重放、8 MiB 上限与凭据形态拒绝。
- `next` 输出 `mode`、预算状态、已计划探针（按 `probe.plan` 登记顺序）、未决异议与下一步建议。
- `probe.plan` 的字段为 `campaignId`、`hypothesisId`、`question`、`predictions{ifTrue,ifFalse}`、`costUnits`、`stopIf`，可选 `rivalId`、`instrumentId`。**没有** `priority` 排序输出；`costUnits` 仅用于 campaign 预算闸门。
- 旧台账中的 `discrimination`、`latency`、`risk` 仍可读但不参与计算；新 `probe.plan` 拒绝这些字段。

### `weiyang_check`（19 项）

17 项继承太和：`math:eval`、`math:stats`、`math:unit`、`math:int`、`math:hash`、`math:date`、`logic:check`、`logic:syllogism`、`cipher:substitution`、`cite:check`、`code:check`、`claim:gate`、`risk:audit`、`team:plan`、`inference:check`、`change:lens`、`change:diff`。另加 `bayes:update`、`calibration:score`。支持 `{op,args}` 或 `{jobs:[...]}`（最多 50 项）。

`probe:priority` 已移除。`code:check{run:true}` 会在当前 OS 用户下执行代码；默认只做静态检查。所有检查只验证给定输入下的形式性质。

### `weiyang_gist`

按 `question` 从 `text` 选取原句，字符预算不足时返回 `complete:false`；不是生成式摘要。

### `weiyang_taihe`（20 ops）

`frame`、`evidence`、`test`、`council`、`clarify`、`incident`、`archive`、`design`、`reflect`、`act.plan`、`act.review`、`path.*` 等领域/流程台账；保留原会话级 `.dsh/taihe/sessions` 路径、`TAIHE_*` 错误码与只读 `legacySessionId`。

### `weiyang_verify`（0.9.0，可执行验证计划 + 编码项目闸门）

`op`：`map` / `validate` / `run` / `example` / `discover` / `gate`。把太和的 `frame → evidence → test → council → audit` 方法论落成声明式 JSON 计划，并由运行器执行确定性检查、证据校验、审阅闸门与判据汇总；同时提供 Node API 与 CLI。`discover`/`gate` 是给编码循环用的轻量项目检查入口。

**计划字段**

- `version`：必须为 `1`；`name`、`claim`：必填字符串；`scope`：可选。
- `checks`：1–100 项，每项含 `id`、`kind`、可选 `description` / `required`（默认 `true`）与 `expect`。
- `criteria`：可选 0–100 项 `{id, statement, checks:[checkId], required?}`；引用不存在的 check 会在校验阶段报错。
- `evidence`：可选 0–100 项 `{id, type:"file"|"text", path?|text?, sha256?, required?}`；文件路径相对 `cwd`，文本最多 8000 字符，文件最多 8 MiB；`sha256` 为 64 位十六进制。
- `reviews`：可选 0–50 项 `{id, reviewer, role?, decision:"approve"|"reject"|"abstain", statement, required?}`；`approve` 为通过、`reject` 为失败、`abstain` 为阻塞。
- 计划序列化上限 1 MiB；检查与对象必须为合法 JSON，拒绝保留键（`__proto__` 等）。

**检查种类（`kind`）**

- `check`：调用 `weiyang_check` 的 19 个 op 之一（`op`、`args`、`expect`）。`runCheck` 支持 `bayes:update`/`calibration:score`；其余 17 项走 `runVerify`。
- `pnp-lfp`：`args` 直接传给有限模型正 Datalog，例如 `domainSize`、`facts`、`rules`、`query`。
- `pnp-circuit`：`args` 传给电路实验台，例如 `{action:"dag", n:2, truthTable:"0110"}`。
- `command`：`command` 为字符串（经 shell）或字符串数组（直接 spawn）；可选 `cwd`、`timeoutMs`（100–600000，默认 60000）与 `expect`。**仅在运行时显式 `allowCommands: true` 或 CLI `--allow-commands` 时执行**；计划本身不能授权，执行以当前 OS 用户运行且无沙箱。不传 `expect` 时默认断言 `exitCode=0` 且 `timedOut=false`；传入 `expect` 则替换默认断言。stdout/stderr 每流最多保留 16 KiB（超出标记 `truncated`）；0.14.0 起命令结果另含完整字节流的 `stdoutSha256`/`stderrSha256` 与 `stdoutBytes`/`stderrBytes`（不受截断影响，可被 `expect` 断言，用于复跑对账）。
- `custom`：`handler` 命名 Node API `options.handlers` 中的处理器，`args` 为对象，`expect` 必填；CLI/DSH 没有处理器时该检查为 `blocked`。

**断言（`expect`）**

每项为 `{path?, ...operators}`，路径支持 `value.ok`、`queryResult.holds`、`$.items[0].id`、`["a.b"]`；操作符至少一个：`equals`、`notEquals`、`exists`、`truthy`、`contains`、`matches`、`gte`、`lte`、`gt`、`lt`、`length`（整数或 `{gte,lte}`）、`in`、`type`（`string|number|boolean|object|array|null`）。路径缺失时只有 `exists:false` 可通过；断言失败、执行抛错或命令非零退出都会使该检查为 `failed`。

**报告与闸门**

- `status`：`passed` 需要所有 `required` 检查、判据、证据和审阅均通过；任一 `required` 失败为 `failed`；无 `required` 失败但至少一个 `required` 项被阻塞（命令未授权、审阅弃权、处理器缺失、路径越界等）为 `blocked`。`ok` 仅在 `passed` 时为 `true`。
- 报告包含 `planHash`、`methodology`、`summary`（checks/criteria/evidence/reviews 的通过/失败/阻塞计数）、逐项结果与 `warnings`；`optional` 项失败不会阻止 `passed`，但会记录 warning。
- CLI 退出码：`0` 通过、`1` 失败、`2` 阻塞、`3` 无效计划/用法/运行错误。`--root DIR` 会把证据路径与命令 `cwd` 限制在目录内；`--cwd DIR` 指定相对路径基准；`--out FILE` 写入报告。
- Node API（`@dsm93721/dsh-weiyang-engineering/verify`）：`validateVerificationPlan(plan)`、`exampleVerificationPlan(variant?)`（`"basic"` 默认；`"numeric-repro"` 为复跑对账示例；DSH 工具用 `op:"example", variant:"numeric-repro"`）、`runVerificationPlan(plan, {cwd, root, allowCommands, handlers})`，以及 `discoverProjectChecks(baseCwd)`、`runProjectGate({baseCwd, discovery, checks, commands, allowCommands, timeoutMs})`；计划无效时抛出 `VerificationPlanError`（`code: "WEIYANG_VERIFY_INVALID_PLAN"`）。
- 报告中的 `passed` 只表示计划声明的形式闸门通过，不证明 claim 在计划外为真；`reviews` 是自报标签，不验证签名、身份或独立性；命令和 `code:check run:true` 均在当前 OS 用户下无沙箱执行。

**编码项目闸门（0.9.0）**

- `discover`：只读识别 cwd 的项目与建议命令，不执行命令、不读取环境变量、不联网。支持 Node（`package.json` 的 `test`/`lint`/`typecheck`/`type-check`/`build`，自动识别 npm/pnpm/yarn/bun）、pytest、Go（`go.mod`）、Rust（`Cargo.toml`）；返回 `discovery.project`、`packageManager`、`checks[{id,command,source}]` 与 `suggested`。
- `gate`：单次运行选中检查。`checks` 取 `discover` 的 id；`commands` 为显式 shell 命令；两者都不传时运行 `suggested`（Node 优先 `test`）。必须显式 `allowCommands:true`，否则 `blocked` 且不执行。`timeoutMs` 为每命令超时（100–600000，默认 120000）。
- 输出 `status=passed|failed|blocked`；结果含每项 `exitCode`、`timedOut`、`durationMs`，仅失败项带最多 6 行/约 480 字符的 `tail`。通过项不返回 stdout/stderr，减少编码循环的 token 消耗。
- 边界：`passed` 只表示列出的命令在超时前退出 0；不证明测试充分、代码正确或环境安全；不自动修复、不做隐式缓存、不自动选择变更相关测试；命令以当前 OS 用户无沙箱执行。

示例计划见 [examples/verify-plan.json](examples/verify-plan.json)、[examples/verify-plan-command.json](examples/verify-plan-command.json) 与 [examples/verify-plan-numeric-repro.json](examples/verify-plan-numeric-repro.json)（打印固定 stdout 并断言其 sha256；`node` 不在 PATH 时需换成解释器绝对路径）。

### `weiyang_method`（0.5.0，工程哲学方法台）

`op`：`map` / `explain` / `select` / `brief` / `audit`。它是确定性的方法检索与语言脚手架，不调用模型、不联网。

- 方法目录：26 张卡（20 张历史方法卡 + 0.14.0 新增 6 张实践来源卡：`dual-implementation-recompute`、`bit-layout-audit`、`unfiltered-enumeration`、`finite-vs-asymptotic`、`scope-implication-audit`、`review-correction-loop`），按 7 个家族组织（定义与名实、论证与逻辑、怀疑与视角、证据与纲领、条件与辩证、设计/系统、工程失效与安全学习）；每张卡含 `era`、`source`、`station`、`value`、`operation`、`questions`、`moves`、`guard`、`next`、`auditFields`、`automation`。
- `map`：列出方法卡、家族、阶段和审计字段。
- `explain`：`id` 指定方法 ID 或短别名（如 `popper`、`simon`、`kant`、`safety`、`triz`），返回历史站、可迁移价值、操作、问题、动作、守卫、下一步和自动化落点。
- `select`：按 `situation`（可带 `goal`、`stage`、`limit`）做关键词与阶段评分；`methods` 显式给出时按列表顺序返回，未知 ID 以 `WEIYANG_METHOD_UNKNOWN_ID` 拒绝。阶段为 `frame/probe/design/audit/incident/decide/handoff/learn`。
- `brief`：生成紧凑语言对象：`headline`、`oneLine`、`primitives`、`questions`、`moves`、`guards`、`auditChecklist`、`nextAction`、`automation`、`note`，以及可直接阅读的 `text`。`limit` 为 1–8（默认 4）；`methods` 最多 8 项。
- `audit`：输入 `claim`，可选 `scope`、`baseline`、`evidence`、`falsifier`、`alternatives`、`assumptions`、`unknowns`、`stopRule`、`failureModes`、`maintenance`；`methods` 为空时默认使用苏格拉底定义、培根/笛卡尔、皮尔士/波普尔/库恩三张卡。按所选卡的 `auditFields` 并集报告 `requiredFields`、`presentFields`、`missingFields`、`checklist`、`status`（`ready`/`needs-work`）和下一步。
- `audit` 的 `ready` 只表示结构字段齐全，不判断内容真实、证据充分、概率校准或审阅独立；它不替代 `weiyang_verify`、`weiyang_check` 或实际试验。
- Node API：`@dsm93721/dsh-weiyang-engineering/method` 导出 `executeMethod`、`methodMapView`、`METHODS`、`getMethod`、`METHOD_INPUT_SCHEMA`。历史路线、20 站价值、6 张实践卡和设计推理见 [METHODS.md](METHODS.md)。完整卡片是外置按需清单；0.14.0 起 `weiyang-env-context` 在 `preset=weiyang` 下额外注册静态运行时上下文 `weiyang:method-habits`（默认 `methodHabits:true`），每会话提供一段非强制“方法习惯”摘要；完整正文仍按需调用 `weiyang_method`。

### `weiyang-env-context`（0.8.0，自动环境反馈层，不是工具）

工程包新增的 Host 行 `weiyang-env-context` → `./lib/env-context.js`，通过 `ctx.systemPrompt.context()` 注册 `weiyang:env`（`order: 230`、`required: false`、`interpolate: false`），在模型步骤组装前提供一段受限快照。它不注册工具，不需要模型主动调用；默认仅对 `session.header.agentPreset === "weiyang"` 生效，子代理默认排除。0.14.0 起同一行还注册静态 `weiyang:method-habits`（`order:235`，默认 `methodHabits:true`，`false` 则不注册；相同预设/子代理过滤）：每会话输出 `METHOD_HABITS_TEXT` 约 430 字符的“方法习惯”背景摘要（明确非流程约束、可自由取舍、不限制推理路径；只列 6 张实践卡 id 与按需 `weiyang_method` 入口），不调用工具、不新增能力，也不占 `weiyang:env` 的 `maxChars`/`optionalBudget`。

- 联动信息：`preset`、`session.requestContext()` 的 `provider/model`；provider 为 `weiyang` 时追加 `gateway=weiyang`。输出采用面向模型的 `key=value` 语法（`[ENV]`、`turn=`、`ctx=`、`usage=` 等），不使用说明文或中文标签。
- 硬件容量提示（0.13.0）：基础层第二行追加 `hw=cpu<N>t/ram<X>G`，即逻辑线程数与总内存（GiB，0.1 精度）。模块加载时由 Node `os.availableParallelism()`（回退 `os.cpus().length`）与 `os.totalmem()` 读取一次并缓存，每次组装只做字符串拼接；不 spawn 子进程、不调用 WMI/PowerShell、不做基准测试、不写盘。隐私边界：不读取或注入 CPU 型号、主机名、系统版本、负载、空闲内存、GPU 或任何序列号；`hardware`（默认 `true`）设为 `false` 或读取失败时省略 `hw=`。它只是容量代理，不是性能基准。
- 预算信息：可选读取 `tokenMeter.contextPressure()` 的 `projectedTokens`/`pressureTokens` 与 `contextWindow`，按 `pressureBand`（默认 10）显示压力范围桶；可选读取 `sessionProjections` 的 `tokenUsage`（未缓存输入 + 缓存读 + 缓存写，及输出），从 `usageBand` 起按量级放大桶（如百万级用 1M 桶），减少每一步都改写的自指噪声。
- 其他：`agents.turnBoundaryOf().lastTurn`；不重复 cwd、沙箱、审批、工具清单或时间；时间由 `time-context` 另行注入。缺失服务时保留可用字段并写明“缺项不猜测”，不抛出。
- 0.7.0 状态传感器（仅非空时追加，来自同步内存读取）：`goal`（阶段、轮次、最多 36 字符目标文本、blocked code）、`plan`（active/pending）、`jobs`（running/stopping 计数）、`team`（pending/in_progress/completed 计数）、`subagents`（occupied/limit）。对应服务缺失或 Agent 不可用时静默省略。
- 0.7.0 事件反馈：订阅 `session/event`，从 `tool/call`/`tool/result`/`turn/start`/`turn/end` 维护每会话的当前轮与上一轮工具失败数及最后的失败工具名；非 `completed` 的回合结束原因会显示。订阅 `workspace/changes` 事件序号，通过 `workspaceChanges.summary(sessionId, seq)` 读缓存摘要，显示最近工作区文件数、增删行数和前 `workspaceFiles` 个路径（仅当文件总数不超过 `workspaceListThreshold`，默认 5；大变更只报计数）；初次载入最多回看最近 100 个会话事件，不扫描磁盘。
- 反馈是**事件驱动**的，不轮询、不调 LLM、不写文件。只有 DSH 标记为 `isError`/`error` 的工具结果和异常回合结束会计入；工具以普通文本返回的软失败不计入（例如 `weiyang_check` 的“未通过：missing arg”）。
- 可配置：`enabled`（默认 `true`）、`presets`（默认 `["weiyang"]`；可设 `["*"]`）、`includeSubagents`（默认 `false`）、`pressureBand`（1–100）、`usageBand`（正整数）、`maxChars`（200–4000，默认 480）、`optionalBudget`（0–2000，默认 220）、`hardware`（布尔，默认 `true`）、`sensors`（`goal`/`plan`/`jobs`/`team`/`subagents`/`workspace`/`feedback`，默认全开；`[]` 关闭扩展层）、`workspaceFiles`（0–5，默认 2）、`workspaceListThreshold`（0–50，默认 5）。
- 效用/成本护栏：可选信号按效用优先级（`fb` > `plan` > `jobs` > `goal` > `ws` > `team` > `sub`）逐个加入，同时受独立 `optionalBudget` 与整体 `maxChars` 约束；预算不足时高价值信号优先保留，并始终保留基础层与 `note` 边界。当前示例基础层约 200 字符（无传感器/反馈时，含 `hw=`）。内容不变时 runtime-context 不重复写入；新增传感器/事件只触发一次快照更新，不额外调用模型或工具。
- 语义边界：这是宿主注入的上下文快照，不是模型自省，不读取隐藏推理、logits 或未写入上下文的草稿；数值是估算/上次 provider 报告，不是账单，模型切换或压缩后可能短暂混合。它不唤醒空闲代理；主动唤醒需要另加 `followup`/watcher。内容不变时 DSH 的 runtime-context 机制不会重复写入。
- Node API：`@dsm93721/dsh-weiyang-engineering/env-context` 导出 `apply`、`buildEnvSnapshot`、`normalizeConfig`、`createFeedbackState`、`reduceSessionEvent`、`SENSOR_IDS`、`METHOD_HABITS_TEXT`、`name`、`inject`。

### `weiyang-immune` / `weiyang_scar`（0.10.0，会话级免疫疤痕反射）

工程包的 Host 行 `weiyang-immune` → `./lib/immune.js` 注册反射层与工具 `weiyang_scar`。它把工具失败从“反馈里可见”推进为“宿主侧有后果”：只观察 DSH 最终标记为 `isError` 的工具结果，按“工具名 + 排序后的完全相同参数”的 SHA-256 摘要累计；默认第 2 次失败后武装，下一次相同调用由 `tools/pre-execute` 以 `WEIYANG_SCAR_BLOCKED` 拒绝，冷却 2 分钟。成功执行同一调用会清除疤痕；参数变化即另一调用，不受该疤痕影响。

- 只统计预设过滤命中的会话（默认 `presets:["weiyang"]`、`includeSubagents:false`）；取消、审批拒绝、未知工具、宿主不支持等控制类错误不计；工具以 `ok:false` 返回的软失败不在范围内（它们不是 DSH `isError`）。
- 疤痕只存在于当前进程的会话内存：保存短 id、工具名、错误码、截断错误文本、计数与时间；不保存完整参数、不写磁盘、不联网、不调模型。默认 `ttlMs` 1 小时、`maxScars` 64；重启或重建会话即丢失，不跨会话继承。
- `weiyang_scar` 的 `map` 查说明；`status` 返回当前会话疤痕（id、tool、errorCode、strikes、blockedForSec、ageSec）；`forgive` 必须且只能在 `args` 中指定 `all`/`id`/`tool` 之一，`reason` 只回显。阻断错误文本包含 id，条件变化后可据此豁免。
- 配置：`enabled`（默认 `true`）、`presets`、`includeSubagents`、`mode`（`enforce` 默认 / `observe` 只记录）、`strikeThreshold`（1–10，默认 2）、`cooldownMs`（默认 120000）、`ttlMs`（默认 3600000）、`maxScars`（1–512，默认 64）。失败时 fail-open：免疫层自身异常不会阻止普通工具调用。
- 边界：这是短时反射启发式，不验证错误根因，也不判断重试是否真的安全；可能误伤“条件刚变化但仍在冷却期”的合法重试。它不改变审批、权限、沙箱或模型路由，也不替代 `weiyang_verify`/`weiyang_check`。

### `./metabolism` 与 `weiyang-metabolism`（0.11.0–0.12.0，observe-only）

Node API `@dsm93721/dsh-weiyang-engineering/metabolism` 是纯函数/内存状态模块；0.12.0 的 Host 行 `weiyang-metabolism`（`./lib/metabolism-host.js`）把它接到 `preset=weiyang` 会话。该行只注册一个运行时上下文 `weiyang:metabolism`，不注册工具，也不执行任何阻断或配额。

- 纯模块：按 `groupKey` 维护在线贝叶斯/RLS 后验；特征为截距、上下文压力、上一步消耗、近期速率、团队负载、任务负载、错误率；观测到归一化消耗增量后更新。`predictBurn` 输出下一步/给定 horizon 的后验预测区间；`observeMetabolism` 先更新上一组特征，再输出当前报告。
- 动态量：`floor` 是下一步后要保留的余量（默认按下一步上界算；`horizon` 是其后还需覆盖的步数，当前以同一特征作持续性近似）；`budget` 是当前余量区间与 `floor` 算出的下一步允许消耗区间；`zone` 比较消耗区间与预算区间，恶化立即、改善需连续确认。
- 无固定配额：`normalizeMetabolismConfig` 只接受置信水平、遗忘、过程噪声、先验标准差、初始噪声、噪声下限、速率平滑、滞回步数与最大组数；`floor`/`budgetTokens`/`maxTokens` 等未知键会抛错。Host 行配置只接受 `enabled`、`presets`、`includeSubagents`，其他键也会被拒绝。物理硬边界由窗口与余量 `[0,1]` 给出。
- Host 读取：`tokenMeter.contextPressure` 的 `contextWindow` 与 `projectedTokens`（否则 `pressureTokens`）；`sessionProjections` 的 `tokenUsage` 累计量，相邻累计量之差作为 `observedTokens`（`uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens`）；`provider/model/preset/contextWindow` 作为组键。重载后状态全新；路由或窗口改变开始新组并重置用量基线。
- Host 特征：`teamLoad` = 子代理 `running/limit`；`taskLoad` = 活跃后台任务 + 待处理/进行中团队任务 + 活跃计划 + 活跃/阻塞目标的开放项数，经 `open/(open+2)` 压到 `[0,1)`；`errorRate` = 当前轮（无则上一轮）DSH `isError` 工具结果数 / 工具调用数。可用组件参与，缺失组件在 `missing` 中列出；`taskLoad` 只在所有组件都不可读时缺失。`horizon=1`，`reserve` 没有不确定性区间。
- Host 节奏：首条观测只建立用量基线（`n=0`）；只有新的累计用量才更新后验，且每次新用量只记一次；同一组装点的重复调用返回缓存行，不重复推进估计或滞回。
- 输出：Host 注入 `[META] observe-only; no-quota; budget=next-step range; group=… n=… W=… reserve=…[…,…] floor=… budget=[…] burn=[…] h=… zone=… hard=0..1 …`。`formatMetabolismReport` 是纯模块的渲染 helper；Host 在每个模型步骤组装前按需注入（内容变化时由 DSH 记录为 runtime-context）。
- 边界：只观察，不阻断、不清空、不限制工具调用；没有跨会话/跨重载持久化、压缩事件处理、风险概率第二头或 actuator；没有真实会话校准、任务效果或成本节省证据。上下文行本身会增加少量上下文开销；`tokenMeter` 数字是估算/上次 provider 报告，不是账单；区间是统计预测，不是保证。

### `pnp_lab`（P/NP Lab）

`claim_add`、`claim_update`、`claim_review`、`claim_link`、`claim_list`、`claim_report`、`barrier`、`status`、`help`。主张状态为 `proved` / `conditional` / `open` / `external` / `failed` / `note`；链接关系为 `implies` / `equivalent` / `contradicts`。`claim_report` 默认以 `P_ne_NP` 为目标，列出直接/全部蕴含路径、等价类与环，并给出 `unreviewedProved`（proved 但无 passed review 且无用户批准的 claim）；`barrier` 按七个布尔标记给出障碍提醒。

**0.14.0 结构化复核字段**（均可选、向后兼容 v1）：

- `parts`：最多 30 条子主张 `{statement, status, note?}`，各自带状态，用于表达“公式已证、猜想仍 open”这类混合结论；传 `[]` 清空。
- `review`：`{status: "none"|"pending"|"partial"|"passed"|"failed", reviewer?, date?, summary?, items?:[{name?, verdict:"pass"|"fail"|"na", note?}], corrections?:[string]}`；由 `claim_review{id, review}` 记录；**只记录复核，不自动改 claim 状态**。传 `{status:"none"}` 可清空记录。
- `scripts`：最多 20 条脚本/证据路径（只记录，不执行）；传 `[]` 清空。
- `userApproved`：布尔，显式用户批准标记（自报）。
- **proved 闸门**：`claim_add`/`claim_update` 的写入结果若 `status=proved`，或任一 `parts[].status=proved`，必须有 `review.status=passed` 或 `userApproved:true`，否则返回 `PNP_REVIEW_REQUIRED` 且不写入；已 proved 的 claim 若把 `review` 改成非 passed（`claim_review`）同样被拒，需先把状态降为 conditional/open。读取旧 v1 台账时没有 review 的 proved claim 仍可读、可改 notes，但再次写入 `status=proved` 会触发闸门。
- `claim_list` 支持 `status`、`reviewStatus` 与 `needsReview:true`（pending/partial 或 proved 缺 passed review 且未用户批准）过滤；返回项附加 `reviewState` 与 `needsReview`。`status` 动作增加 `unreviewedProved` 与 `needsReview` 计数。
- 复核、`userApproved` 与脚本路径都是自报字段，不是独立验证；闸门只保证记账形式一致。

台账位于 `<workspace>/.pnp-lab/claims.json`，保留 v1 结构：`{version:1, claims, links}`（新字段可选）。写入使用锁（与未央台账相同的 5 秒等待/陈旧锁恢复实现）、原子替换、2 MiB 上限，并拒绝符号链接/越界路径、危险 ID、损坏 JSON 和并发丢失。只读动作不创建目录。

### `pnp_lfp`（P/NP LFP Lab）

`run`、`examples`、`help`。`run` 接受 `domainSize`（1–30，默认 4）、`facts`、`rules`、可选 `query` 与 `maxIterations`（1–10000）。语法为的事实 `E(0,1)` 与安全规则 `R(x,z) :- R(x,y), E(y,z)`；变量小写、项为变量或整数常量、头变量必须在体出现。返回最小不动点、`converged`、关系元组和查询结果。

这是**正 Datalog**（单调 LFP 片段），没有否定、计数、聚合或内建序，不证明不可定义性。为防同步计算失控，每个原子最多 12 项，单次中间绑定或候选超过 100000 时明确报错；`domainSize`、数组条数与字符串长度另有 schema 边界。

### `pnp_circuit`（P/NP Circuit Lab）

`synth`、`dag`、`anf`、`stats`、`permanent`、`examples`、`help`。

- `synth`：n≤3，`maxGates` 1–20（默认 20），返回 NAND **公式（树）** 最小门数与公式树；输入/常数 0、1 免费，`NOT = NAND(x,x)`，重复子公式重复计数。
- `dag`：n≤2，返回允许共享子电路的 **NAND DAG** 最小门数与门网表。XOR 的 DAG 为 4 门，公式为 5 门；不能用 `minNandFormulaGates` 代替电路复杂度。
- `anf`：n≤8 真值表（长度 2^n），返回 ANF、代数次数、项数、重量。
- `stats`：n=1、2、3 全部函数的最小 NAND 公式门数分布（`maxGates=20`）。
- `permanent`：1–6 阶整数方阵的 permanent 与 determinant；输入项限 −1000…1000，结果超出 JavaScript 安全整数范围时拒绝。

真值表按输入下标 `0..2^n-1` 排列，`x1` 是最高位。上述均为有限小模型实验，不证明渐近下界或 P vs NP。

## 2. 注册形态：Host 工具 + 两个上下文行 + 一个免疫反射行

本包插入六行：

- `tool-weiyang` → `./lib/index.js`：注册 `weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_verify`、`weiyang_method`；
- `tool-weiyang-taihe` → `./lib/taihe/index.js`：注册 `weiyang_taihe`。
- `tool-weiyang-pnp` → `./lib/pnp/index.js`：注册 `pnp_lab`、`pnp_lfp`、`pnp_circuit`。
- `weiyang-env-context` → `./lib/env-context.js`：注册 `weiyang:env` 与静态 `weiyang:method-habits` 运行时上下文；默认仅 `preset=weiyang` 生效，不是工具。
- `weiyang-metabolism` → `./lib/metabolism-host.js`：注册 `weiyang:metabolism` observe-only 运行时上下文；默认仅 `preset=weiyang` 生效，不是工具，也不注册 `weiyang_metabolism`。
- `weiyang-immune` → `./lib/immune.js`：注册 `weiyang_scar` 工具与 `tools/result`/`tools/pre-execute` 钩子；默认仅 `preset=weiyang` 生效，疤痕只在会话内存中。

0.11.0 的 `./metabolism` 仍是纯 Node API；0.12.0 才由 `weiyang-metabolism` Host 行调用它。补丁仍不注册 `weiyang_metabolism` 工具。

它**不插入** `preset-engineering` 或任何 `@deepseek-ai/dsh-agent-preset` 行，不提供 persona，不设置 `agent-preset-registry` 的默认值，也不注册模型路由。Host 级工具在 profile 的所有预设会话中可用，因此不需要也不提供一个专门的工程预设；模式菜单不会因本包新增条目。

终端、文件、搜索、网页、子代理、计划/目标/日程等能力由会话当前所选预设提供，不属于本包。

## 3. 与未央演化插件的分工

| 能力 | 本包（工程工具） | `@dsm93721/dsh-weiyang`（演化） |
|---|---|---|
| 工具 | `weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_verify`、`weiyang_method`、`weiyang_taihe`、`pnp_lab`、`pnp_lfp`、`pnp_circuit`、`weiyang_scar`；另有 `weiyang-verify` CLI 与 `./verify`、`./method`、`./immune`、`./metabolism`、`./metabolism-host` API | `weiyang_evolve`、`weiyang_models` |
| agent 预设 | **无**（不注册） | `weiyang`（未央·演化） |
| 默认预设 | 不修改 | 本 bundle 设为 `weiyang` |
| 模型路由 | 不提供；使用 DSH 现有选择 | `weiyang-model-gateway`（`weiyang` route） |
| 自动环境上下文 | `weiyang-env-context`（默认仅 `weiyang` 预设；提供路由、压力、累计用量与轮次快照） | 提供 `weiyang` 预设与可选模型网关；不注入环境快照 |
| 代谢观测 | `weiyang-metabolism`（默认仅 `weiyang` 预设；observe-only 的 floor/budget/zone 行；无工具、无执行器） | 提供 `preset=weiyang` 与路由/窗口；不注入代谢行 |
| 失败反射 | `weiyang-immune`（默认仅 `weiyang` 预设；相同工具+参数重复 `isError` 后阻断下一次；会话内存） | 不提供 |
| 方法重心 | 工程计算、验证与电脑操作 | 自我进化方法：blueprint → 新插件/预设/运行时 → 下一代 |

两个包的 Host 行 id 与工具名不重合；本包不注册任何预设。两个包可独立安装，本包不设置 profile 默认预设。本包的自动环境上下文只读取未央演化提供的 `preset=weiyang` 及其当前路由，不反向修改该预设或路由。

原先独立的 `pnp-lab`、`pnp-lfp-lab`、`pnp-circuit-lab` 已由 0.3.0 的 `tool-weiyang-pnp` 吸收；由于工具名保持不变，升级时应先移除这三个旧 bundle，避免同名 Host 工具重复注册。旧 `.pnp-lab/claims.json` 原样可读，不需要迁移或改名。

## 4. 边界

自报记录、条件计算、自报 PASS 不是独立验证；`weiyang` 台账不自动迁移太和旧记录；工具不联网（除外部网页工具与 `code:check run` 等显式动作）。`weiyang-env-context` 只注入运行时快照，不执行工具、不唤醒代理、不替代实际检查；其数字是估算或上次报告，不是计费。`weiyang-immune` 的疤痕只识别相同失败的重复，不验证根因；它只存在当前会话进程，可能误伤条件已变化的合法重试，可豁免或设为 `observe`。`weiyang-metabolism` 只注入 observe-only 观测，不阻断、不限额、不落盘、不跨重载保留；`teamLoad`/`taskLoad`/`errorRate` 是可用服务的近似值，`horizon=1`；没有真实会话校准、压缩处理、风险概率第二头或 actuator，也没有货币预算/账单上限，不保证任务效果或成本。详见 [TESTING.md](TESTING.md)。
