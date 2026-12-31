# 未央识神 · Weiyang Shishen

工程工具插件，带自动环境上下文行、observe-only 代谢观测行、会话级免疫反射行，以及纯代谢估计 API；独立于未央元神插件（`@dsm93721/dsh-weiyang`）。

## 安装后出现

- **工具**：`weiyang`（工作区台账与下一步建议）、`weiyang_check`（19 项确定性核验）、`weiyang_gist`（有据抽取压缩）、`weiyang_verify`（可执行验证计划与编码项目 `discover`/`gate`：检查断言、证据哈希、审阅闸门与判据；command 结果含全量 `stdoutSha256`）、`weiyang_method`（工程哲学方法台：26 张方法卡 = 20 张历史 + 6 张实践来源、情境选择、紧凑语言与结构审计）、`weiyang_taihe`（太和 0.9.0 兼容的 20 个领域/流程 ops）、`pnp_lab`（P/NP 主张关系图、结构化 parts/review 与障碍清单）、`pnp_lfp`（有限模型正 Datalog 求值）、`pnp_circuit`（小型 NAND/ANF/矩阵实验台）、`weiyang_scar`（查看/豁免当前会话的重复失败疤痕）。
- **可编程入口**：`@dsm93721/dsh-weiyang-engineering/verify` 与 `./method` Node API，以及 `bin/weiyang-verify.js` CLI（`weiyang-verify`），供脚本/CI 直接运行验证计划和调用方法台；不依赖模型或网络。
- **自动环境上下文**：`weiyang-env-context` 在 `preset=weiyang` 下自动注入当前路由、轮次、上下文压力桶与累计用量桶；这是宿主注入的近似快照，不是模型自省，也不是工具。可用 `cordis.patch.yml` 的 `enabled:false` 关闭，或把 `presets` 扩到其他预设。
- **代谢观测（0.12.0）**：`weiyang-metabolism` 在 `preset=weiyang` 下读取 `tokenMeter` 压力与 `sessionProjections` 的 `tokenUsage` 增量，并读取可选的团队/任务/错误信号，在线学习后注入一行 `[META] observe-only; no-quota; … floor=… budget=[…] burn=[…] zone=…`。它只观察，不阻断、不限制、不落盘；默认排除子代理。`enabled:false` 可关闭，`presets` 可扩大范围。
- **免疫反射**：`weiyang-immune` 观察 DSH 最终工具结果；同一工具以完全相同参数连续失败达到阈值后，阻止下一次相同调用一个冷却期。只对 `preset=weiyang` 生效、只在会话内存中保存短 id/错误码/计数，不落盘、不跨重启；`weiyang_scar` 可查看和豁免。可用 `mode:"observe"` 只记录不阻断。
- **代谢估计 API**：`./metabolism` 是纯 Node API，按组在线学习消耗权重，并从后验区间与当前余量实时计算 `floor`/`budget`/`zone`；`./metabolism-host` 是只读适配与上下文注册。没有固定配额配置，也不注册 `weiyang_metabolism` 工具。
- **技能**：`weiyang-playbook`，按需加载，不常驻 prompt。
- **不新增 agent 预设**：本包不插入 `preset-engineering` 或 `@deepseek-ai/dsh-agent-preset` 行。模式菜单保持原样；工程工具作为 Host 级工具，在当前 profile 的任意预设会话中可用。

## 与其他插件的关系

本包插入 `tool-weiyang`、`tool-weiyang-taihe`、`tool-weiyang-pnp`、`weiyang-env-context`、`weiyang-metabolism` 与 `weiyang-immune` 六行。它不注册 `weiyang_evolve`、`weiyang_models`、`weiyang-model-gateway` 或 `preset-weiyang`，也不设置 `agent-preset-registry` 的默认值。可与未央元神插件同时安装；`weiyang-env-context`、`weiyang-metabolism` 与 `weiyang-immune` 默认读取演化预设 `weiyang` 的运行时信息，但不改动它。

0.3.0 起，原先独立的 `pnp-lab`、`pnp-lfp-lab`、`pnp-circuit-lab` 由 `tool-weiyang-pnp` 接管。工具名、动作与 `.pnp-lab/claims.json` 路径不变；升级时先从 profile 移除三个旧 bundle，再重载工程包。旧目录仅作历史源码保留。

## 自动验证计划（0.4.0）

`weiyang_verify` 把太和的布势、取证、测试、审阅和复核方法落成声明式计划：`name/claim/scope/criteria`、`evidence`（可校验 `sha256`）、`checks`（`weiyang_check`/PNP/命令/自定义处理器）、`reviews`（`approve`/`reject`/`abstain`）与 `expect` 断言。运行器返回 `passed`/`failed`/`blocked`，CLI 退出码为 `0/1/2/3`；命令仅在显式 `allowCommands:true` 或 `--allow-commands` 时执行。

0.9.0 加入编码循环用的轻量项目闸门：`discover` 只读识别 Node/pytest/Go/Rust 项目与建议命令；`gate` 用一次调用运行 `checks`（发现 id）或 `commands`（显式 shell），返回紧凑 `passed/failed/blocked`、逐项退出码/耗时与失败 `tail`。它不做隐式缓存、不自动修复；`passed` 仅表示所列命令在超时前退出 0，不证明代码正确或测试充分。命令同样需要显式 `allowCommands:true`，以当前 OS 用户无沙箱执行。

0.14.0 在原计划模型不变的前提下加了复跑对账：`command` 结果给 `stdoutSha256`/`stderrSha256`/`stdoutBytes`/`stderrBytes`（对完整字节流计算，不受 16 KiB 显示截断影响），可在 `expect` 中断言；`example` 增加 `variant:"numeric-repro"` 模板，演示固定输出 + 哈希对账。哈希相等等于输出字节相同，不证明脚本逻辑或数值为真。

## 工程哲学方法台（0.5.0）

`weiyang_method` 把 20 站哲学/工程思想史与 6 张本地研究实践卡压成可调用方法卡：`select` 做确定性的情境/阶段匹配，`brief` 给出短语言、问题、动作、守卫和已有工具落点，`audit` 检查边界、基线、证据、证伪、未知、维护等结构字段是否写出。历史与方法卡是设计性转译，不是原典校勘或真理裁决；详见 [METHODS.md](METHODS.md)。

## P/NP 台账的复核闸门（0.14.0）

`pnp_lab` 的 claim 现在可带 `parts`（子主张各自 status）、`review`（逐项 verdict + 更正 + 复核者/日期）与 `scripts`（路径列表，不执行）；`claim_review{id, review}` 只记录复核、不改 claim 状态。写入 `status=proved`（claim 或任一 part）时，若没有 `review.status=passed` 且 `userApproved` 不为 `true`，返回 `PNP_REVIEW_REQUIRED` 并拒绝写入；已 proved 的 claim 也不能把 review 改成非 passed，除非先降级。旧 v1 台账的 proved claim 仍可读、可改 notes，但显式重写 `status=proved` 会触发闸门。`claim_list` 可按 `reviewStatus`/`needsReview` 过滤，`claim_report` 列出 `unreviewedProved`。复核与用户批准都是自报标签，不是独立验证。

## 自动环境反馈层（0.8.0）

`weiyang-env-context` 通过 `ctx.systemPrompt.context()` 注册 `weiyang:env`，在每个模型步骤组装前（内容变化时）提供短快照：`preset`、当前 `provider/model`、轮次、上下文压力范围桶、累计 token 用量桶、粗粒度硬件提示 `hw=`（0.13.0：逻辑线程数与总内存，模块加载时由 Node `os` 读取一次并缓存，配置 `hardware:false` 可关闭）；0.7.0 起再按需附加 `goal`/`plan`/`jobs`/`team`/`sub` 状态、最近工作区文件变化摘要和本轮/上轮工具失败与异常结束原因。0.8.0 改用面向模型的 `key=value` 语法（`[ENV]`、`fb=`、`ws=` 等），按效用优先级（`fb` > `plan` > `jobs` > `goal` > `ws` > `team` > `sub`）和独立 `optionalBudget`（默认 220 字符）分配可选反馈；大工作区变化只报计数、不列长路径。可选行没有数据时不出现，预算不足时按优先级取舍并保留基础层；基础层约 200 字符（含 `hw=`），扩展数据来自同步内存读取和 `session/event` 订阅，不扫描磁盘、不调 LLM。它默认只对 `preset=weiyang` 生效，子代理默认排除；服务缺失时保留可用字段并注明 `omitted=unknown`，不猜测。快照是宿主注入的近似观测，不是模型自省、账单或真实任务结果；不读取隐藏思维链或密钥，不唤醒空闲代理；`hw=` 只含逻辑线程数与总内存，不含 CPU 型号、主机名、系统版本、负载或空闲内存。

0.14.0 起同一 Host 行还注册第二个 `ctx.systemPrompt.context()`：`weiyang:method-habits`（`order:235`、`required:false`、`interpolate:false`）。当配置 `methodHabits:true`（默认；`false` 则完全不注册）且会话命中相同预设/子代理过滤时，输出静态常量 `METHOD_HABITS_TEXT`：一段约 430 字符、第一人称倾向的“方法习惯”摘要，明确不是流程约束、可自由取舍、不限制推理路径，列出 6 张实践卡 id 与按需 `weiyang_method` 入口。它是独立的每会话运行时上下文块，不占 `weiyang:env` 的 `maxChars`/`optionalBudget`；不调用工具、不强制流程、不新增代码能力或权限。它只是模型可见的背景提示，不是权重内化，也不改变完整方法卡仍需按需调用的边界。

## 免疫疤痕反射（0.10.0）

`weiyang-immune` 通过 `tools/result` 观察最终工具结果，并以 `tools/pre-execute` 执行宿主侧阻断。它只记录 DSH 标记为 `isError` 的失败；以“工具名 + 排序后的完全相同参数”的 SHA-256 摘要作为键。默认第 2 次相同失败后武装，下一次相同调用返回 `WEIYANG_SCAR_BLOCKED` 并暂停 2 分钟；成功调用会清除疤痕，参数变化即视为不同调用。它只保存短 id、工具名、错误码、截断错误文本与计数，默认 1 小时 TTL、每会话最多 64 条，全部在内存；重启或重建会话不保留，不跨会话继承。`weiyang_scar` 提供 `map`/`status`/`forgive`；`forgive` 只能指定 `all`、`id`、`tool` 之一。配置支持 `mode:"observe"` 只记录不阻断，以及阈值、冷却、TTL 与容量。

## 代谢估计与 observe-only 上下文（0.11.0–0.12.0）

`./metabolism` 提供 `normalizeMetabolismConfig`、`createBurnModel`、`buildMetabolismFeatures`、`predictBurn`、`updateBurnModel`、`createMetabolismState`、`observeMetabolism` 与 `formatMetabolismReport`。每个 `groupKey` 有独立的后验：零均值先验、带遗忘与过程噪声的贝叶斯/RLS 权重、下一步预测区间。`floor` 是由动态需求区间定义的“下一步后保留余量”，`budget` 是当前余量与 `floor` 算出的下一步允许消耗区间，`zone` 比较预测消耗与预算；恶化立即、改善需连续确认。`confidence`、`forgetting`、`priorSd`、`hysteresisSteps` 等只是估计/控制设置，`floor`/`budgetTokens`/`maxTokens` 等配置键会被拒绝。

0.12.0 的 `weiyang-metabolism` 是它的 observe-only Host 适配器：在 `ctx.systemPrompt.context()` 注册 `weiyang:metabolism`，读取 `tokenMeter.contextPressure`（`projectedTokens`，否则 `pressureTokens`）与 `sessionProjections` 的 `tokenUsage` 累计量，以相邻累计量之差作为观测；用 `provider/model/preset/window` 分组。`observedTokens` 包含 `uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens`，它是 token 用量估计，不是账单。`teamLoad` 取子代理 `running/limit`；`taskLoad` 是活跃后台任务、未完成团队任务、活跃计划与活跃/阻塞目标的开放项数经 `open/(open+2)` 压到 `[0,1)`；`errorRate` 是当前轮（无则上一轮）DSH `isError` 工具结果/工具调用。读不到的组件显式列入 `missing`；`taskLoad` 在所有组件都不可读时缺失。`horizon` 固定为 `1`，`reserve` 无不确定性区间。

首条观测只建立基线（`n=0`），只有新的累计用量才更新后验；同一组装点重复调用返回缓存行。重载、路由或窗口改变都会开始新组/新基线；没有跨会话或跨重载持久化。输出只是在模型步骤前按需注入的 `[META] observe-only; no-quota; budget=next-step range; …` 行，不注册 `weiyang_metabolism` 工具，不阻断、不限额、不清空上下文。没有压缩事件处理、风险概率第二头或 actuator；没有真实会话校准，也没有任务效果或成本节省证据。

## 边界

记录、概率、预算、PASS 与验证标签仍为自报或条件计算；`weiyang_verify` 的 `passed` 只覆盖计划声明的检查、证据哈希和形式审阅闸门，`gate` 的 `passed` 只覆盖所列命令的退出码，不验证证据来源真实性、审阅者身份独立性、测试充分性或 claim 在计划外为真。`review` 是自报标签；命令、`gate` 和 `weiyang_check` 的 `code:check run:true` 会以当前 OS 用户执行、无沙箱，仅用于受信输入。`weiyang_method` 的历史卡是方法检索脚手架，关键词匹配不理解语义，`audit` 只检查结构字段是否写出；完整卡片正文是外置按需清单，不是模型权重知识（0.14.0 起 `weiyang-env-context` 的静态 `weiyang:method-habits` 每会话只给一段非强制习惯摘要）。`weiyang-env-context` 只提供近似环境快照：token 数字是估算/上次 provider 报告，不是账单；不唤醒空闲代理，也不构成独立验证。`weiyang-immune` 的疤痕是会话内、进程内的重复失败启发式：不验证根因、不保存完整参数、不跨重启，可能误伤条件已变化的合法重试；可豁免、改配置或设 `observe`。`weiyang-metabolism` 只注入 observe-only 估计行：预算与下限由 token 观测和后验实时计算，不是用户配额或账单上限；没有跨会话/跨重载持久化、压缩处理、风险概率第二头或 actuator；`teamLoad`/`taskLoad`/`errorRate` 是可用服务的近似特征，`horizon=1`；未经真实会话校准或在线效果验证。PNP 实验台是有限/小模型仪器，不证明 P vs NP 或渐近下界；`pnp_lab` 的路径只是已登记链接的记录，`barrier` 不验证证明；`pnp_lab` 的复核闸门只约束记账形式（`review.status=passed` 或 `userApproved` 自报标记），不验证复核质量、独立性或结论为真。详见 [FEATURES.md](FEATURES.md) 与 [TESTING.md](TESTING.md)。
