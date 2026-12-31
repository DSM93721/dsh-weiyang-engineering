# 变更记录

## 0.15.0 — 2026-12-31

- 移除 `weiyang-env-context` 自动注入的 `weiyang:method-habits` 运行时上下文与 `methodHabits` 配置；该 Host 行现在只注册 `weiyang:env` 快照。`lib/env-context.js` 不再导出 `METHOD_HABITS_TEXT`。
- 新增 `lib/method/habits.js`，把原约 430 字符的静态“方法习惯”摘要 `METHOD_HABITS_TEXT` 移入静态工具 `weiyang_method`：它现在出现在工具描述（`lib/index.js`）与 `map` 输出（`view.habits` / `【静态方法习惯】` 段，`lib/method/engine.js`）；`lib/method/index.js` 导出该常量。文本改为“静态工具提示”，仍明确不是流程约束、可自由取舍、不限制推理路径，不出现强制调用词。
- 保持不变：26 张方法卡、`audit` 结构字段检查、Host 工具集合、权限/预设/模型路由；`cordis.patch.yml` 仍为六行。`dsh-weiyang` 的 persona、genome 与表观层未改。
- 测试：工作区 Node v26.15.0 下 `node:test` **167 passed / 0 failed**；三个 registration-smoke 通过；DSH 0.4.0-rc.2 的 Electron Node 下 `bundle-check.mjs` **46 passed / 0 failed / 0 skipped**（`env-context-no-method-habits` 替代旧的 method-habits 上下文检查）。0.15.0 尚未做桌面 profile 重载后的在线核对（安装/重载由用户决定）。
- 文档同步：README、FEATURES、DETAIL、METHODS、TESTING、SKILL、CHANGELOG 与包版本；版本号 0.14.0 → 0.15.0。

## 0.14.0 — 2026-12-31

- 方法台 `weiyang_method` 新增 6 张**实践来源**方法卡（共 26 张：20 张历史 + 6 张实践）：`dual-implementation-recompute`（双实现复算/对拍）、`bit-layout-audit`（位编码、掩码与边界审计）、`unfiltered-enumeration`（枚举全分布，先全集再极值）、`finite-vs-asymptotic`（有限 w 与渐近分开）、`scope-implication-audit`（候选/家族、充分/必要、猜想/已证）、`review-correction-loop`（逐项 verdict + 反例 + 精确替换 + 台账回写）。来源为本会话 22 轮 P/NP 研究的本地复核记录（`era`/`source` 已标明本地实践），不是历史原典，也未做效果验证。
- `pnp_lab` 增加结构化字段与复核闸门（v1 台账向后兼容，新字段均可选）：claim 可带 `parts`（最多 30 条子主张，各自 status/note）、`review`（`status: none|pending|partial|passed|failed`、reviewer/date/summary/items[{name,verdict,note}]/corrections[]）、`scripts`（最多 20 条路径，仅记录不执行）与 `userApproved`（布尔）。新增 `claim_review{id, review}`：只记录复核，不自动改 claim 状态。写入结果若 `status=proved` 或任一 `parts[].status=proved`，且没有 `review.status=passed` 也没有 `userApproved:true`，返回 `PNP_REVIEW_REQUIRED` 并拒绝写入；已 proved 的 claim 把 review 改为非 passed 同样被拒（需先降级）。旧 v1 台账中无 review 的 proved claim 仍可读、可改 notes，但显式重写 `status=proved` 会触发闸门。`claim_list` 新增 `reviewStatus`/`needsReview` 过滤并附 `reviewState`/`needsReview`；`status` 增加 `unreviewedProved`/`needsReview` 计数；`claim_report` 增加 `unreviewedProved`。复核与用户批准都是自报标签，不是独立验证。
- `weiyang_verify` 的 `command` 检查结果新增 `stdoutSha256`/`stderrSha256` 与 `stdoutBytes`/`stderrBytes`：对完整字节流计算（不受 16 KiB 捕获截断影响），可在 `expect` 中断言，用于“复跑与记录输出对账”。`example` 新增 `variant:"numeric-repro"` 模板（`docs/examples/verify-plan-numeric-repro.json`：打印固定 stdout 并断言 exitCode/stdout/stdoutSha256/stdoutBytes/未截断）；`variant` 仅允许用于 `example`。哈希相等只表示输出字节相同，不证明脚本逻辑或数值为真。
- “默认知识”落点（本包内）：`weiyang-env-context` 新增第二个 `ctx.systemPrompt.context()` 注册 `weiyang:method-habits`（`order:235`、`required:false`、`interpolate:false`），在新增布尔配置 `methodHabits:true`（默认，可设 `false` 关闭）时，按与 `weiyang:env` 相同的预设/子代理过滤输出一段静态“方法习惯”摘要（导出常量 `METHOD_HABITS_TEXT`，约 430 字符）。文本是第一人称倾向（“我倾向/先问”），明确“不是流程约束，可自由取舍；不限制推理路径”，只列 6 张实践卡 id 与按需入口 `weiyang_method{op:"brief"}`/`explain`；不调用工具、不强制流程、不新增代码能力、不改权限。这是宿主注入的每会话可见背景提示，不是权重内化；完整卡正文仍需调用 `weiyang_method`。未修改另一包 `@dsm93721/dsh-weiyang` 的 persona、genome 或表观状态。
- 文档同步：README、FEATURES、DETAIL、METHODS、TESTING、CHANGELOG、weiyang-playbook SKILL、locale、package 描述与 CHANGELOG；版本号 0.13.0 → 0.14.0。补丁仍为六行，不注册/修改 agent 预设，不改默认预设/模型。
- 测试：`node:test` **167 passed / 0 failed**（新增 pnp_lab 复核闸门/旧台账兼容用例、verify numeric-repro/完整流哈希用例、方法卡 26 张与实践卡可选性用例、工具 variant 校验用例、env-context 方法习惯注册/过滤/关闭/非强制措辞用例）；三个 registration-smoke 通过；Electron Node 下 `bundle-check.mjs` **46 passed / 0 failed / 0 skipped**（新增 `env-context-method-habits` 检查）。0.14.0 尚未做在线重载核对（安装/重载由用户决定）。

## 0.13.0 — 2026-12-31

- 环境反馈层 `weiyang-env-context` 新增粗粒度硬件容量提示：基础层第二行追加 `hw=cpu<N>t/ram<X>G`（逻辑线程数 + 总内存，GiB 0.1 精度）。由 Node `os.availableParallelism()`（回退 `os.cpus().length`）与 `os.totalmem()` 在模块加载时读取一次并缓存，每次快照只拼接字符串；不 spawn 子进程、不调用 WMI/PowerShell、不做基准测试、不写盘。
- 隐私边界：只导出逻辑线程数与四舍五入后的总内存；不读取或注入 CPU 型号、主机名、系统版本、负载、空闲内存、GPU 或任何序列号；配置新增 `hardware`（布尔，默认 `true`），设为 `false` 或读取失败时省略 `hw=` 字段。
- 测试：`test/env-context.test.mjs` 增加 `formatHardware`/`detectHardware`/快照格式/隐私（无型号与主机名）/`hardware:false` 用例；原 `maxChars` 预算用例因基础层增加约 17 字符由 210 调到 230。`bundle-check.mjs` 增加 `env-context-hardware` 检查。全量 `node:test` **162 passed / 0 failed**；Electron Node 下 `bundle-check.mjs` **45 passed / 0 failed / 0 skipped**；三个 registration-smoke 通过。
- 文档同步：README、FEATURES、DETAIL、TESTING、SKILL、locale、package 描述与 CHANGELOG；补丁 `weiyang-env-context` 配置显式加 `hardware: true`。版本号 0.12.0 → 0.13.0。
- 在线核对：见 `docs/examples/live-0.13.0-verification.json`；工程包重载后当前 `preset=weiyang` 会话的 `[ENV]` 第二行出现 `hw=cpu8t/ram7.8G`（本机读数）。该记录是本地自报，不是独立验证或性能基准。

## 0.12.0 — 2026-12-31

- 新增 Host 行 `weiyang-metabolism`（`./lib/metabolism-host.js`，导出 `./metabolism-host`）与运行时上下文 `weiyang:metabolism`（order 240，`required:false`）：observe-only 在线代谢观测。读取 `tokenMeter.contextPressure`（`projectedTokens`，否则 `pressureTokens`）与 `sessionProjections` 的 `tokenUsage` 累计量；相邻累计量之差作为 `observedTokens`（`uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens`）；按 `provider/model/preset/contextWindow` 分组。首条观测只建立用量基线（`n=0`），仅新的累计用量才更新后验；同一组装点重复调用返回缓存行，不重复推进估计或滞回；路由/窗口改变开始新组并重置用量基线。
- 特征来源：`teamLoad` = 子代理 `running/limit`；`taskLoad` = 活跃后台任务 + 待处理/进行中团队任务 + 活跃计划 + 活跃/阻塞目标的开放项数，经 `open/(open+2)` 压到 `[0,1)`；`errorRate` = 当前轮（无则上一轮）DSH `isError` 工具结果/工具调用。可用组件参与；缺失项写入 `missing`，`taskLoad` 在所有组件都不可读时缺失；`horizon=1`，`reserve` 无不确定性区间。
- 注入内容为一行紧凑的 `[META] observe-only; no-quota; budget=next-step range; … floor=… budget=[…] burn=[…] zone=… hard=0..1 …`。Host 配置只接受 `enabled`/`presets`/`includeSubagents`，拒绝其他键（含固定配额/floor 键）；估计器使用纯模块默认设置。它不注册 `weiyang_metabolism` 工具，不阻断、不限额、不执行、不写盘、不调模型。
- 边界（按本轮决定）：不实现跨对话/跨重载权重持久化，不处理压缩事件，不做风险概率第二头或 actuator；重载/窗口/路由变化按迭代需要重新建立基线。没有真实会话的区间覆盖率、任务效果或成本节省证据；上下文行本身增加少量上下文开销；`tokenMeter` 是估算/上次报告，不是账单；`floor`/`budget` 是统计预测，不是配额或保证。
- 新增 `test/metabolism-host.test.mjs`（8 项）：Host 配置拒绝配额键；注册与默认过滤；首样本基线、新用量更新与重复组装缓存；错误率/轮次事件映射；缺 `tokenMeter`/`tokenUsage`/agent/可选服务的降级；`teamLoad`/`taskLoad`/`errorRate` 的 0–1 特征；路由/窗口分组与用量基线重置。全量 `node:test` **161 passed / 0 failed**；Electron Node 下 `bundle-check.mjs` **44 passed / 0 failed / 0 skipped**（新增 Host 文件、导出与配置检查；补丁为六行，无 agent 预设行）。
- 在线核对：`plugin_manager set_bundle`（`changed:false`，`application:"applied"`）触发 HMR 后，当前 `preset=weiyang` 会话收到 `[META] observe-only` 行；首条 `n=0` 且 `missing=errorRate`，工具/用量事件后 `n=1` 且 `missing` 清除，后续 `n` 随新用量递增；`floor`/`budget`/`burn` 随状态变化。记录见 `docs/examples/live-0.12.0-verification.json`；这是本地自报，不是独立验证或校准证明。
- 文档同步：README、FEATURES、DETAIL、TESTING、CHANGELOG、locale 的相关描述；补丁注释与 package 描述更新；`weiyang-metabolism` 行默认仅 `preset=weiyang`、排除子代理。

## 0.11.0 — 2026-12-31

- 显示名更新：本插件中文名为“未央识神”，英文标题为 `Weiyang Shishen`；关联演化插件标题改为“未央元神” / `Weiyang Yuanshen`。包名、Host 行 id、工具名、预设名与模型路由均未改；已安装会话需重载插件后才会看到新显示名。相关 locale、工具描述与文档已同步。
- 新增纯 Node 模块 `lib/metabolism.js` 与导出 `@dsm93721/dsh-weiyang-engineering/metabolism`：在线代谢估计。按 `groupKey` 维护独立的后验，特征为截距、上下文压力、上一步消耗、近期消耗速率、团队负载、任务负载、错误率；零均值行为先验、带遗忘与过程噪声的贝叶斯/RLS 更新，输出下一步与可配置 horizon 的后验预测区间。
- 动态量全部由观测与后验计算：`floor` 是下一步后要保留的余量，`budget` 是由当前余量区间与 `floor` 算出的下一步允许消耗区间，`zone` 比较消耗区间与预算；恶化立即、改善需连续确认。没有固定百分比、固定 token 数或可配置配额：`normalizeMetabolismConfig` 只接受置信水平、遗忘、过程噪声、先验标准差、初始噪声、噪声下限、速率平滑、滞回步数与最大组数；`floor`/`budgetTokens`/`maxTokens` 等未知键会抛错。物理硬边界为余量 `[0,1]` 与调用方提供的窗口。
- 提供 `createBurnModel`、`buildMetabolismFeatures`、`predictBurn`、`updateBurnModel`、`createMetabolismState`、`observeMetabolism`、`formatMetabolismReport`；支持可选 `reserveInterval`、缺失协作信号显式列出、`usedTokens > contextWindow` 的 `overCapacity` 标记、窗口变化只重置对应组。模块零依赖、无 I/O、不读 DSH 服务、不调模型、不落盘。
- **没有**接 Host 行、工具或补丁：`weiyang-metabolism`、`weiyang_metabolism` 不存在；仍不改变预设/默认模型。也未实现 DSH 适配器、跨会话后验持久化、风险概率第二头、压缩事件处理或 actuator。合成实验见 `research/metabolism-sim.mjs`；设计与边界见 `research/METABOLISM_HOMEOSTASIS.md`。
- 新增 `test/metabolism.test.mjs`（8 项）：配置拒绝配额键、特征限值、零先验学习与区间收窄、在线基线/更新与动态 floor/budget、可选余量区间与超容量、缺失信号、滞回、组间独立与窗口重置。全量 `node:test` **153 passed / 0 failed**；0.11.0 首轮全量运行出现 1 项既有跨进程锁测试偶发失败，重跑通过（未改锁实现）。Electron Node 下 `bundle-check.mjs` **41 passed / 0 failed / 0 skipped**（新增纯模块文件与导出检查；补丁仍为五行）。
- 文档与设计状态同步：README、FEATURES、DETAIL、TESTING、METHODS、CHANGELOG；本版没有在线重载/调用核对，因为没有新增 Host 行。区间与状态只经合成/单测检验，不是真实会话校准或任务效果证明。

## 0.10.0 — 2026-12-31

- 新增 Host 行 `weiyang-immune`（`./lib/immune.js`）与工具 `weiyang_scar`：会话级“免疫疤痕”反射。通过 `tools/result` 观察 DSH 最终标记 `isError` 的工具结果；以“工具名 + 排序后的完全相同参数”的 SHA-256 摘要为键累计失败。默认第 2 次相同失败后武装，下一次相同调用由 `tools/pre-execute` 以 `WEIYANG_SCAR_BLOCKED` 拒绝，冷却 2 分钟；成功清除、参数变化不命中，`mode:"observe"` 只记录不阻断。
- 边界：疤痕只在当前进程的会话内存（WeakMap）中，默认 TTL 1 小时、每会话最多 64 条；只存短 id、工具名、错误码、截断错误文本和计数，不存完整参数、不落盘、不联网、不调模型；重启/重建会话即清除，不跨会话继承。只统计 `presets` 命中的会话（默认 `weiyang`、不含子代理）；取消、审批拒绝、未知工具等控制类错误和工具普通文本软失败不计。`weiyang_scar` 提供 `map`/`status`/`forgive`，`forgive` 必须且只能指定 `all`/`id`/`tool` 之一。
- 配置：`enabled`、`presets`、`includeSubagents`、`mode`（`enforce`/`observe`）、`strikeThreshold`（1–10，默认 2）、`cooldownMs`（默认 120000）、`ttlMs`（默认 3600000）、`maxScars`（1–512，默认 64）；异常时 fail-open。补丁现为五行（三工具 + 自动环境上下文 + 免疫反射），仍不注册/修改预设、默认模型或模型路由。
- 新增 `test/immune.test.mjs`（11 项）：配置校验、参数规范化/超大跳过、两次失败→阻断、冷却、参数变化不误伤、成功清除、控制错误排除、预设/子代理过滤、observe、TTL/容量、`weiyang_scar`、apply 清理与禁用；`cordis.patch.yml`、`bundle-check.mjs`（39 项）和入口/文档同步。
- 测试：`node:test` **145 passed / 0 failed**（`--test-concurrency=4`，连续两次全量通过）；三个 registration-smoke 通过；Electron Node 下 `bundle-check.mjs` **39 passed / 0 failed / 0 skipped**。默认并行度下既有跨进程锁测试曾偶发争用；测试命令限制文件并发为 4，PNP 并发 worker 在返回允许的 `PNP_BUSY` 时不再以退出码 1 制造假失败（仅测试调度/退出语义，未改锁实现）。
- 在线核对（2026-12-31）：在用户明确要求后，用 `plugin_manager set_bundle`（enabled:true，changed:false）触发桌面 profile 的 HMR 重组；`weiyang_scar` 在当前 `preset=weiyang` 会话加载。对同一缺失文件 `read` 两次（`FS_NOT_FOUND`）后，第三次被 `tools/pre-execute` 以 `WEIYANG_SCAR` 拒绝；`status` 显示 `strikes=2`、`blockedFor=116s` 和 id；按 id `forgive` 后清空。记录见 `docs/examples/live-0.10.0-verification.json`。未度量误拦率、豁免成本或任务效果；未在线验证跨会话/重启、PTC 嵌套与远程主机；这是会话内、进程内的反射启发式原型，不是独立验证或效果证明。

## 0.9.0 — 2026-12-31

- `weiyang_verify` 新增 `discover` / `gate` 编码循环入口：`discover` 只读识别 Node（package.json 的 test/lint/typecheck/build，自动识别 npm/pnpm/yarn/bun）、pytest、Go、Rust 项目与建议命令；`gate` 用一次调用运行选中的项目检查（`checks` 或 `commands`），返回紧凑 `passed/failed/blocked`、逐项退出码/耗时与仅失败项的 `tail`。
- 成本设计：gate 通过项不返回 stdout/stderr；失败 tail 最多 6 行、约 480 字符；discover 不执行命令；不做隐式缓存，避免过期 PASS。命令仍需显式 `allowCommands:true`，以当前 OS 用户无沙箱执行；PASS 只表示所列命令超时前退出 0。
- Node API：`@dsm93721/dsh-weiyang-engineering/verify` 导出 `discoverProjectChecks`、`runProjectGate`、`renderProjectDiscovery`、`renderProjectGate`、`DEFAULT_GATE_TIMEOUT_MS`；runner 导出 `runCommand` 供 gate 复用。
- 补 3 项工具测试（Node 发现/权限/通过/失败/未知检查、pytest/Go 发现、空项目/越界 cwd/字段误用）；`node:test` 134 passed；三个 registration-smoke 通过；Electron 下 `bundle-check` 36 passed；演化包 `split-check` 8 passed。
- 文档：README、FEATURES、DETAIL、TESTING、METHODS、CHANGELOG、locale、`weiyang-playbook` 同步编码循环用法与边界；新增 0.9.0 在线记录。

## 0.8.0 — 2026-12-31

- 反馈效用/成本优化：将 0.7.0 的组合 `态势` 行拆成独立的 `goal`、`plan`、`jobs`、`team`、`sub` 信号，并按效用优先级（`fb` > `plan` > `jobs` > `goal` > `ws` > `team` > `sub`）逐个分配预算；错误与计划/后台等高价值信号优先保留。
- 新增独立 `optionalBudget`（默认 220 字符）并收紧 `maxChars` 默认值（600 → 480）；扩展信号同时受两者约束，预算不足时按优先级取舍，始终保留基础层与“非计费/缺项不猜测”说明。
- 模型可读语言：输出改为 `key=value` 快照（`[ENV]`、`turn=`、`ctx=`、`usage=`、`goal=`、`plan=`、`jobs=`、`ws=`、`fb=`、`team=`、`sub=`、`note=`），用 ASCII 分隔、无句子和重复标签；反馈放在最前，`usage` 标为分桶近似，`note` 保留宿主注入/非计费/缺项边界。
- 大工作区变化降本：文件总数超过 `workspaceListThreshold`（默认 5）时只报文件数与增删行数，不再列出长路径；小变更仍列出最多 `workspaceFiles` 个路径。大变更行形如 `ws=turn 8 files=20 +612/-61`。
- 并发修复：锁释放改为先把锁目录 rename 到唯一 quarantine 路径再删除，避免递归删除与等待者新建锁之间的竞态；全量并行测试下 PNP 跨进程写入不再丢失 acknowledged claim。
- 更新 `cordis.patch.yml`、bundle-check（36 项）与 `test/env-context.test.mjs`（13 项），并同步 README、FEATURES、DETAIL、TESTING、METHODS、locale 与 `weiyang-playbook`。
- 测试：`node:test` 131 passed；三个 registration smokes 通过；Electron 下 `bundle-check` 36 passed。

## 0.7.0 — 2026-12-31

- 扩展 `weiyang-env-context` 为事件驱动的自动环境反馈层：在保留短基础快照的同时，按需追加 `态势`（goal/plan/jobs/team/subagents）、`工作区`（最近文件变化摘要）和 `反馈`（本轮/上轮工具失败与非 completed 回合结束原因）。
- 新增同步内存传感器读取 `goals`、`planMode`、`jobs`、`agentTeams`、`subagents`、`workspaceChanges`（后者只读事件序号对应的缓存摘要，不扫描磁盘）；订阅 `session/event` 的 `tool/call`、`tool/result`、`turn/start`、`turn/end`、`workspace/changes`，不轮询、不调 LLM、不写文件。
- 降成本：常驻基础层压缩到约 178 字符；可选行空则省略，整体受 `maxChars` 预算约束，预算不足先丢弃可选行并保留“非计费/缺项不猜测”说明；新增 `sensors`（默认全开，可设 `[]`）与 `workspaceFiles`（默认 2）配置。
- 反馈边界：只统计 DSH 标记 `isError`/`error` 的工具结果与异常回合结束；以普通文本返回的软失败（例如 `weiyang_check` 的“未通过：missing arg”）不计入。不读取隐藏思维链、logits 或未写入上下文的推理草稿；不唤醒空闲代理。
- 新增/更新 `test/env-context.test.mjs`（12 项，覆盖状态传感器、事件 reducer、工作区种子、预算护栏）、`cordis.patch.yml`、bundle-check（35 项）；更新 README、FEATURES、DETAIL、TESTING、METHODS、locale 与 `weiyang-playbook`。
- 在线核对：重载后基础快照自动出现；缺文件读取失败触发 `反馈：本轮 工具失败1(read)`；短后台任务触发 `态势：jobs=1`，停止中出现 `jobs=0+1停`；记录见 `docs/examples/live-0.7.0-verification.json`。
- 测试：`node:test` 130 passed；三个 registration smokes 通过；Electron 下 `bundle-check` 35 passed。

## 0.6.0 — 2026-12-31

- 新增 Host 行 `weiyang-env-context` → `./lib/env-context.js`：通过 `ctx.systemPrompt.context()` 注册 `weiyang:env` 运行时上下文，模型无需主动调用工具即可在下一步看到受限环境快照。默认只对 `preset=weiyang` 生效，默认排除子代理；这是工程包与未央演化预设的运行时联动。
- 快照包含 preset、当前 `provider/model`、轮次、上下文压力桶（默认 10%）、累计 token 用量桶（默认 10k 起、随量级放大）；provider 为 `weiyang` 时标注未央模型网关。缺失 `tokenMeter`/`sessionProjections` 时降级并注明缺项，不猜测；数值是估算/上次报告，不是账单。
- 新增 `lib/env-context.js`、`test/env-context.test.mjs` 与 `./env-context` 导出；`cordis.patch.yml` 新增第 4 行，默认配置为 `presets: ["weiyang"]`、`includeSubagents: false`、`enabled: true`，不注册预设、不修改默认预设/模型、不唤醒空闲代理。
- 更新 README、FEATURES、DETAIL、TESTING、locale 与 `weiyang-playbook`；更新 bundle 审计和跨包 split-check，确保工程包仍没有 agent 预设行，并明确自动上下文只读取预设/路由。
- 测试：`node:test` 125 passed；三个 registration smokes 通过；Electron 下 `bundle-check` 34 passed；在线重载后在当前 `weiyang` 预设会话中观察到自动注入的环境快照。

## 0.5.0 — 2026-12-31

- 新增 `weiyang_method` Host 工具（工程哲学方法台）：20 张历史方法卡、7 个家族、8 个阶段；`map`/`explain`/`select`/`brief`/`audit`，把历史哲学与工程思想压成可调用的方法原语和紧凑语言，不依赖模型或网络。
- 新增 `lib/method/`：`catalog.js`（方法卡与别名）、`schema.js`（共享输入 schema）、`engine.js`（确定性择选、brief、结构审计）、`index.js`（公共 API）；`package.json` 增加 `./method` 导出。
- `brief` 输出一句话、方法原语、先问、动作、守卫、下一步、已有工具落点与审计清单；`audit` 只检查 `scope`/`baseline`/`evidence`/`falsifier`/`alternatives`/`assumptions`/`unknowns`/`stopRule`/`failureModes`/`maintenance` 等结构字段是否写出，不判断事实真伪。
- 新增 [docs/METHODS.md](docs/METHODS.md)（20 站路线、设计原则、API、来源与限制），更新 README、FEATURES、TESTING、DETAIL、locale 与 `weiyang-playbook`。
- 测试：`node:test` 118 passed；三个 registration smokes 通过（工程行注册 5 个工具）；Electron 下 `bundle-check` 31 passed。

## 0.4.0 — 2026-12-31

- 新增 `weiyang_verify` Host 工具：把太和的 `frame → evidence → test → council → audit` 方法论落成声明式可执行验证计划，支持 `weiyang_check`、`pnp-lfp`、`pnp-circuit`、`command`、`custom` 五类检查与 `path`/`equals`/`contains`/`matches`/`length`/`type` 等断言。
- 新增 `lib/verify/` Node API（`@dsm93721/dsh-weiyang-engineering/verify`）与 `bin/weiyang-verify.js` CLI；支持计划校验、证据哈希、审阅闸门、判据汇总、计划哈希、`passed/failed/blocked` 状态与 `0/1/2/3` 退出码。
- 命令检查必须由运行时显式 `allowCommands:true` 或 `--allow-commands` 授权，默认阻塞；命令以当前 OS 用户运行且无沙箱。计划自身不能授权命令。
- 新增示例计划 [docs/examples/verify-plan.json](docs/examples/verify-plan.json) 与 [docs/examples/verify-plan-command.json](docs/examples/verify-plan-command.json)，并更新 README、FEATURES、TESTING、DETAIL、locale 与 `weiyang-playbook`。
- 测试：`node:test` 111 passed；registration smokes 通过（工程行注册 4 个工具）；Electron 下 `bundle-check` 29 passed。

## 0.3.0 — 2026-12-31

- 将原先独立的 `pnp-lab`、`pnp-lfp-lab`、`pnp-circuit-lab` 并入工程包，新增 Host 行 `tool-weiyang-pnp` → `./lib/pnp/index.js`。
- 保留工具名 `pnp_lab`、`pnp_lfp`、`pnp_circuit`、动作字段和 `.pnp-lab/claims.json` 路径；旧 v1 台账可直接读取。
- `pnp_lab` 写入改用工作区锁、原子替换、2 MiB 上限、路径/符号链接检查与损坏台账 fail-closed，并保留主张图、等价类/环与障碍清单语义。
- `pnp_lfp` 保留正 Datalog 最小不动点语义，补上严格输入 schema 和有限模型计算保护；`pnp_circuit` 保留 NAND 公式/DAG、ANF、统计与 permanent/determinant，并修正 n=8 真值表解析与安全整数溢出边界。
- 更新 bundle 清单、文档、locale、`weiyang-playbook` 技能与测试；`node:test` 94 passed，三个 registration-smoke 通过，bundle 审计 27 passed。

## 0.2.0 — 2026-12-31

- 改为**纯工具插件**：从 `cordis.patch.yml` 移除 `preset-engineering`（未央·工程）预设行及其 persona 与原生工具组合；模式/预设菜单不再新增工程预设。
- 保留 `weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_taihe` 与 `weiyang-playbook` 技能；它们仍由两个 Host 行注册，在任意预设会话中可用。
- 仍不设置默认预设、默认模型或模型路由；profile 中的预设清单与默认值不受本包影响。
- 更新文档、locale、测试：`preset-check.mjs` 改为 `bundle-check.mjs`，核对补丁仅包含两个工具行且不含 agent 预设行。

## 0.1.0 — 2026-12-31

- 从 `@dsm93721/dsh-weiyang` 拆出工程工具包与可选工程预设，作为独立 DSH bundle。
- 保留 `weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_taihe` 与 `weiyang-playbook` 技能。
- 移除按成本/速度/风险自动计算探针优先级的方法；`next` 改为 `probe.plan` 登记顺序；移除 `probe:priority` 核验；`probe.plan` 不再接受 `discrimination`、`latency`、`risk`。
- 工程预设 `engineering` 组合终端、文件、搜索、网页、子代理、计划、目标、日程与工程工具；不设置默认预设/模型，不与未央演化插件行重合。
- 不再常驻注入旧探究 guidance。
