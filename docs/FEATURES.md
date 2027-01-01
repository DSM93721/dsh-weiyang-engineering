# 未央识神功能说明

适用范围：`@dsm93721/dsh-weiyang-engineering@0.19.0`。

0.19.0 是自动化优先的精简版本：只保留 4 条 Host 行（`tool-weiyang`、`weiyang-env-context`、`weiyang-metabolism`、`weiyang-immune`）和 3 个工具（`weiyang_check`、`weiyang_watch`、`weiyang_scar`）。工作区探究台账、验证计划/CLI、太和领域/流程记录、P/NP 实验台、gist 与独立网络探测工具均已移除；已有 `.dsh` 数据与 DSH 附件不删除。

## 1. 工具

### `weiyang_check`（19 项确定性计算器）

单调用 `{op,args}` 或批量 `{jobs:[{op,args}]}`（1–50 项，逐项返回 `ok`/`v`/`err`；任一项失败则顶层 `ok:false`）。`args` 必须为对象；未知顶层字段和未知 op 会被拒绝。

- **未央扩展（2 项）**：`bayes:update`（区间先验 × 似然区间，输出后验区间和 `supports`/`weakens`/`no-change`/`inconclusive`）、`calibration:score`（Brier、base rate、base-rate Brier、skill、均值概率与观测频率）。
- **太和 0.9.0 继承（17 项）**：
  - `math:eval`（精确算术）、`math:stats`、`math:unit`、`math:int`（gcd/lcm/mod/fact/comb/perm/pow/base/frombase 等）、`math:hash`、`math:date`。
  - `logic:check{given,assert}`（VALID/INVALID、反例、一致性；原子数上限）、`logic:syllogism{premises[2],conclusion,existentialImport?}`（直言三段论有效性、反模型、存在含义）。
  - `cipher:substitution`：候选单表替换的内部一致性；不求解明文或历史破译。
  - `cite:check`：引用覆盖、数字、最高级等核对；`source.path` 文件读取上限 2 MiB。
  - `code:check`：默认静态语法检查；`run:true`/`vectors` 明确请求时会在当前 OS 用户下执行代码或子进程（无沙箱，仅受信开发检查）。
  - `claim:gate`：缺项只能 `INCONCLUSIVE`；`risk:audit`：均值/胜率不能盖过最坏损失；`team:plan`：团队规模启发式；`inference:check`：只查比量形式（宗、因、遍充依据、例子与反例），`wellFormed` 不表示命题为真；`change:lens`/`change:diff`：算术形态与差异，不预测未来。
- 数值与区间输入有界；所有结果只针对给定输入，不验证输入概率、事实、来源、证据或结论真实性。`math:eval`/`logic:*` 等无法证明输入前提为真；`bayes:update`/`calibration:score` 的条件性说明随结果返回。

### `weiyang_watch`（短期视觉记忆的控制与回看）

`op`：`map` / `status` / `watch` / `clear`。`args` 仅 `watch` 可带 `limit`（1–6，默认 3）。

- `map`：说明，无需会话。
- `status`：当前会话帧列表（数量、来源、尺寸、字节、年龄），不返回图片。
- `watch`：返回最近 N 帧，工具渲染为“说明文本 + 每帧说明（年龄/来源/尺寸）+ image 内容块”；需要当前模型路由支持图片输入，并消耗视觉 token；`limit` 越界或非法参数被拒绝。
- `clear`：清空当前会话短期帧并在当前实例内阻止旧日志帧回填（插件重载后可按 TTL/窗口再次回填）。

**自动登记**：`tool-weiyang` 监听 `tools/result` 最终结果（`content` 与 `additionalContexts`）与 `session/event` 的 `user/message`，从嵌套内容中提取有效 `{type:"image", attachment}`；只登记实际出现的图片，不生成图片。`web_search` 本身只返回文本来源。忽略自身 `weiyang_watch` 的结果，避免回看再次入帧。

**容量与生命周期**：配置位于 `tool-weiyang.config.vision`，默认 `enabled:true`、`presets:["weiyang"]`、`includeSubagents:false`、`ttlMs:300000`（5 分钟）、`maxFrames:12`、`maxBytes:25165824`（24 MiB）、`maxFramesPerResult:4`、`maxSessions:32`、`backfillEvents:300`。同一 `attachmentId` 去重；超限时从最旧帧开始移除；过期帧由访问时清理与后台 unref 定时器移除；首次 `status`/`watch` 会从 `session.ownEvents()` 最近 `backfillEvents` 条事件回填 TTL 内图片（通过 `tool/call` 映射来源）。只保存附件引用，不复制字节、不写磁盘；到期只移除内存索引，**不删除 DSH 原始附件**。

**智能补帧**：默认 `autoInject:true`、`autoInjectFrames:2`（范围 1–2）、`autoInjectCooldownMs:30000`。在 `tool/result`、`user/message`、`step/start`、`image/offload` 事件后调度微任务：读取 `ctx.get("agents").get(session.id)` 的 live agent，对照 `session.deriveMessages()` 中仍存在的所有 image 块（包括 `offloaded:true` 的），只把最近 `autoInjectFrames` 帧中完全不在当前请求消息里的帧，通过 `agent.inject()` 注入；消息为 `source.kind="weiyang-visual"`、`form="notice"` 的 user 消息，含一句说明和图片块。仍在请求中或仅被 DSH 标记 `offloaded` 的图片不会重注（offload 是路由图片上限导致的省略，重注可能再次触发 `IMAGE_OFFLOAD_REQUIRED`）；每帧每次内存生命周期最多自动补一次；同会话冷却；`agent.inject()` 不唤醒空闲代理，消息等待下一个被接纳的步骤；注入消息会写入会话日志并消耗视觉 token。卸载时取消待执行微任务；异常被捕获，不影响会话事件流。

**边界**：插件卸载或进程重启后帧索引清空；`agent.inject` 是尽力而为的恢复，不判断图片与当前任务的相关性，也不保证模型采用；图片回看效果取决于当前模型路由的图片输入能力与 DSH 图片省略策略。

### `weiyang_scar`（免疫疤痕控制）

`map`/`status`/`forgive`；`forgive` 的 `args` 只能包含 `all`、`id`、`tool` 之一，且提供有效原因可回显但不持久化。`status` 返回当前会话活跃疤痕（id、工具、错误码、连续失败数、剩余冷却秒数）；`status`/`forgive` 需要会话。它不写磁盘、不跨进程，也不替代错误根因检查。

## 2. 自动 Host 行

### `weiyang-env-context`

通过 `ctx.systemPrompt.context()` 注册动态 `weiyang:env`，默认只在 `preset=weiyang`、非子代理下提供；`enabled:false` 可关闭，`presets` 可扩大范围。

- 基础层：`[ENV]`、`preset`、当前 `provider/model`、`turn`、`ctx`（上下文压力范围桶）、`window`、`usage`（累计 token 用量桶；大于 1M 时按 Mi 缩放）、粗粒度 `hw=`（逻辑线程数与总内存；模块加载时缓存，`hardware:false` 可关闭；不含 CPU 型号、主机名、负载或空闲内存）与 `note`。
- 可选行按效用优先级 `fb` > `net` > `plan` > `jobs` > `goal` > `ws` > `team` > `sub`，在独立 `optionalBudget`（默认 220 字符）和总 `maxChars`（默认 480）内注入；没有数据时不出现。
- `net=`：0.17.0 起后台低频 TCP 握手监视器异步刷新缓存，把最近结果压成单行 `net=ok rtt=..ms jitter=..ms`、`net=jittery ... loss=..%`、`net=slow ...` 或 `net=down`；默认每 60 秒采样，`network:false` 时不启动、不出现。只发 TCP 握手，不发载荷，不测带宽/DNS/代理或具体 API 健康；只是瞬时提示，不自动切模型或改路由。独立 `weiyang_net` 工具已在 0.19.0 移除，但 `./net-probe` API 与自动监视器保留。
- 传感器：`goal`/`plan`/`jobs`/`team`/`subagents`（当前可用服务的内存状态）、`workspace`（最近会话事件中的工作区变化；大变更只报计数）、`feedback`（本轮/上轮工具失败与异常结束）；`workspaceFiles`（默认 2）与 `workspaceListThreshold`（默认 5）限制列表。数据来自同步内存读取、`session/event` 订阅与后台低频探测；不扫描磁盘、不调 LLM、不读取隐藏思维链或密钥，不唤醒空闲代理。
- 服务缺失时保留可用字段并显式标 `omitted=unknown`，不猜测；数字是估算或上次报告，不是账单；不执行工具、不替代实际检查。

### `weiyang-metabolism`

observe-only 的在线贝叶斯代谢 Host 适配器。配置只接受 `enabled`/`presets`/`includeSubagents`（默认仅 `weiyang`、排除子代理）；`enabled:false` 可关闭，拒绝任何配额/预算配置键。

在 `ctx.systemPrompt.context()` 注册 `weiyang:metabolism`，读取 `tokenMeter.contextPressure`（优先 `projectedTokens`，否则 `pressureTokens`）与 `sessionProjections` 的 `tokenUsage` 累计量，以相邻累计量之差作为观测；用 `provider/model/preset/window` 分组。`teamLoad` 取子代理 `running/limit`；`taskLoad` 是活跃后台任务、未完成团队任务、活跃计划与活跃/阻塞目标的开放项数经 `open/(open+2)` 压到 `[0,1)`；`errorRate` 是当前轮（无则上一轮）DSH `isError` 工具结果/工具调用。读不到的组件显式列入 `missing`。首条观测只建立基线（`n=0`），只有新的累计用量才更新；路由或窗口变化会开新组/新基线；没有跨会话/跨重载持久化。

输出仅为 `[META] observe-only; no-quota; budget=next-step range; … floor=… budget=[…] burn=[…] h=1 zone=…` 行；不注册工具，不阻断、不限额、不清空上下文，不处理压缩，没有真实会话校准、风险概率第二头或 actuator；`horizon=1`，`reserve` 无不确定性区间。

### `weiyang-immune`

通过 `tools/result` 观察最终工具结果，通过 `tools/pre-execute` 执行宿主侧阻断。只记录 DSH 标记 `isError` 的失败；以“工具名 + 排序后的完全相同参数”的 SHA-256 摘要为键（不支持序列化或超长参数会跳过）。默认 `strikeThreshold:2`，第二次相同失败后武装，下一次相同调用返回 `WEIYANG_SCAR_BLOCKED`，默认冷却 `cooldownMs:120000`；成功调用清除疤痕；参数变化即视为不同调用；策略拒绝/取消类错误不记录。只保存短 id、工具名、错误码、截断错误文本与计数，默认 `ttlMs:3600000`、每会话 `maxScars:64`、全部在内存；只对配置的预设（默认 `weiyang`）生效、默认排除子代理；`mode:"observe"` 只记录不阻断。`weiyang_scar` 是它的查看/豁免入口。疤痕只识别相同失败的重复，不验证根因，可能误伤条件已变化的合法重试。

## 3. 模块 API 与技能

- Node API：`./check`（`runCheck`）、`./calc`（`bayesRange`、`calibrationSummary`）、`./net-probe`、`./vision`、`./env-context`、`./immune`、`./metabolism`、`./metabolism-host`；不提供 CLI，不对外导出旧台账/验证/领域/PnP 接口。
- `./metabolism` 导出 `normalizeMetabolismConfig`、`createBurnModel`、`buildMetabolismFeatures`、`predictBurn`、`updateBurnModel`、`createMetabolismState`、`observeMetabolism` 与 `formatMetabolismReport`；`./metabolism-host` 是其只读 Host 适配器。没有固定配额设置；`floor`/`budgetTokens`/`maxTokens` 等配置键会被拒绝。
- `weiyang-playbook` 技能按需加载，只描述当前保留的自动层、计算器、`weiyang_watch` 与 `weiyang_scar`，不常驻 prompt。

## 4. 边界与关系

- 本包插入 `tool-weiyang`、`weiyang-env-context`、`weiyang-metabolism`、`weiyang-immune` 四行；不注册 `weiyang_evolve`/`weiyang_models`/`weiyang-model-gateway`/`preset-weiyang`，不设置 `agent-preset-registry` 默认值，不写凭据，不改 DSH 权限/沙箱/审批。
- 自动层只做观察、索引、提示和窄反射，不自动写共享台账、不自动生成审计/审批、不自动执行命令、不自动切换模型路由、不删除 DSH 附件。所有计算、检查、PASS、估计与记录都是条件性形式结果或自报，不是独立验证、真理裁决或任务效果证明。详见 [DETAIL.md](DETAIL.md) 与 [TESTING.md](TESTING.md)。
