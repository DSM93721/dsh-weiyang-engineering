# 未央识神 · Weiyang Shishen

自动化优先的 DeepSeek Harness 工程插件，版本 0.19.0。保留自动环境上下文、短期视觉记忆与智能补帧、observe-only 代谢观测、会话级免疫疤痕反射，以及太和 0.9.0 的确定性计算器 `weiyang_check`。独立于未央元神插件（`@dsm93721/dsh-weiyang`）。

## 安装后出现

- **工具（3 个）**：
  - `weiyang_check`：19 项确定性计算/核验，单次或 `jobs` 批量；17 项继承太和 0.9.0（math、logic、cipher、cite、code、claim、risk、team、inference、change），另加 `bayes:update`、`calibration:score`。
  - `weiyang_watch`：短期视觉记忆的 `map`/`status`/`watch`/`clear` 控制与显式回看入口；自动登记和智能补帧由同一 Host 行后台执行。
  - `weiyang_scar`：`map`/`status`/`forgive`，查看或显式豁免当前会话的免疫疤痕。
- **自动环境上下文**：`weiyang-env-context` 只在 `preset=weiyang` 下自动注入 `weiyang:env`：路由、轮次、上下文压力/用量桶、粗粒度硬件 `hw=`、低频 `net=`，以及按预算取舍的目标/计划/后台任务/团队/子代理/工作区/工具反馈。不是工具，不唤醒空闲代理，不读取隐藏思维链或密钥；数字是估算或上次报告，不是账单。
- **短期视觉记忆与智能补帧**：`tool-weiyang` 自动登记当前会话工具结果与用户消息中的真实 image 块为有界帧索引（只存 DSH 附件引用，不复制字节、不落盘）；默认 5 分钟/12 帧/24 MiB 后过期，`weiyang_watch` 可查看、回看或清空。默认智能补帧只把已从当前请求消息中消失的最近 1–2 帧通过 `agent.inject()` 补到下一步；仍在请求中或仅被 DSH 标记 `offloaded` 的图片不会重注；每帧一次、冷却 30 秒。注入会写入会话日志并消耗视觉 token；不删除 DSH 原始附件。
- **代谢观测**：`weiyang-metabolism` 在 `preset=weiyang` 下读取 token 压力、累计用量增量及可选团队/任务/错误信号，在线估计后只注入一行 `[META] observe-only; no-quota; … floor=… budget=[…] burn=[…] zone=…`。不阻断、不限额、不落盘、不跨重载；首条只建基线，`horizon=1`，不是真实计费或配额。
- **免疫反射**：`weiyang-immune` 观察 DSH 最终工具结果；同一工具 + 完全相同参数重复失败达到阈值后阻断下一次相同调用一个冷却期；只对 `preset=weiyang` 生效、只存会话内存；`weiyang_scar` 可查看或豁免；`mode:"observe"` 只观察。
- **纯模块**：`./metabolism`（在线贝叶斯代谢估计）、`./vision`、`./net-probe`、`./env-context`、`./immune`、`./check`、`./calc`、`./metabolism-host`。
- **技能**：`weiyang-playbook`，按需加载，只覆盖当前保留的功能。
- **不新增 agent 预设**：不插入 `@deepseek-ai/dsh-agent-preset` 行，不修改 `agent-preset-registry` 的默认值；工具作为 Host 级工具在当前 profile 的任意预设会话中可用，自动层默认仅在 `preset=weiyang` 的非子代理会话中生效。

## 0.19.0 裁剪

移除：工作区探究台账 `weiyang`、验证计划/项目闸门与 CLI、太和 20 个领域/流程 ops、三个 P/NP 实验台、有据压缩 `weiyang_gist`、独立网络探测工具 `weiyang_net`。保留 `lib/net-probe.js` 作为自动 `net=` 采样依赖；保留 `lib/taihe/verify/**` 与 `lib/taihe/inference.js` 作为 `weiyang_check` 的计算器内核。

删除的是插件能力、相关测试与文档；不会删除已有 `.dsh/weiyang/`、`.dsh/taihe/`、`.pnp-lab/` 记录或 DSH 附件。需要清理旧数据时由用户另行决定。补丁从六行缩为四行，不注册预设、不改默认预设/模型/路由、不写凭据。

## 视觉记忆细节

`weiyang_watch` 把当前会话中实际出现的图片当作短期帧：`tool-weiyang` 监听 `tools/result`（`content` 与 `additionalContexts`）和 `session/event` 的 `user/message`，从嵌套内容中提取有效 `{type:"image", attachment}`。帧按时间排序，默认最多 12 帧、合计 24 MiB、TTL 5 分钟；超出上限从最旧帧移除，过期帧由访问时清理与后台 unref 定时器移除；相同 `attachmentId` 只登记一次；同一结果最多登记 4 帧。首次 `status`/`watch` 会从会话日志最近 300 条事件回填 TTL 内的图片；`clear` 后在当前实例内不会从旧日志回填（重载后可按 TTL/事件窗口再回填）。默认只跟踪 `preset=weiyang` 的非子代理会话，配置位于 `tool-weiyang.config.vision`。

智能补帧默认开启：在 `tool/result`、`user/message`、`step/start`、`image/offload` 事件后的微任务里调度一次，读取 `session.deriveMessages()` 中仍存在的所有 image 块（包括 `offloaded:true`），取最近 `autoInjectFrames`（默认 2，范围 1–2）帧，只把完全不在当前请求消息里的帧通过 live agent 的 `agent.inject()` 注入下一步（`agent/inbox/spliced` 的 next-step 队列）；消息为 `source.kind="weiyang-visual"`、`form="notice"` 的 user 消息，包含一句说明文本和图片块。仍在请求中的图片不重复发送；仅被 DSH 标记 `offloaded:true` 的图片不自动重注（避免再次触发路由的 `IMAGE_OFFLOAD_REQUIRED`）；每帧每次内存生命周期最多自动补一次；同会话冷却 `autoInjectCooldownMs`（默认 30000ms）；卸载时取消待执行微任务。`agent.inject()` 不唤醒空闲代理，消息等待下一个被接纳的步骤；注入消息会持久化到会话日志并消耗视觉 token。

`watch` 返回最近 `limit`（1–6，默认 3）帧的图片内容块与每帧说明（年龄、来源、尺寸）；`status` 只返回紧凑帧列表；`clear` 丢弃当前会话帧索引。`web_search` 本身只返回文本来源，不产生图片；CUA 截图、`read_image` 或其他返回 image 块的工具可被登记；本包不生成图片。`watch` 需要当前模型路由支持图片输入，图片会消耗视觉 token，DSH 的图片省略策略仍可能作用于较早图片。

边界：只保存 DSH 附件引用，不复制字节、不写磁盘、不生成视频文件；到期自动删除的是识神自己的内存索引，**不删除 DSH 原始附件**。插件卸载、进程重启或 `clear` 后索引清空（同时清除自动补帧的一次性记录）；`weiyang_watch` 忽略自身工具结果，避免回看结果再次入帧。

## 自动环境反馈层

`weiyang-env-context` 通过 `ctx.systemPrompt.context()` 注册 `weiyang:env`，在每个模型步骤组装前（内容变化时）提供短快照：`preset`、当前 `provider/model`、轮次、上下文压力范围桶、累计 token 用量桶、粗粒度硬件提示 `hw=`（逻辑线程数与总内存，模块加载时读取一次并缓存，`hardware:false` 可关闭）、按需单行 `net=`，以及 `goal`/`plan`/`jobs`/`team`/`sub` 状态、工作区文件变化摘要和本轮/上轮工具失败与异常结束原因。可选行按效用优先级（`fb` > `net` > `plan` > `jobs` > `goal` > `ws` > `team` > `sub`）和独立 `optionalBudget`（默认 220 字符）分配；大工作区变化只报计数、不列长路径。可选行没有数据时不出现，预算不足时按优先级取舍并保留基础层；数据来自同步内存读取、`session/event` 订阅与后台低频 TCP 探测，不扫描磁盘、不调 LLM。默认只对 `preset=weiyang` 生效，子代理默认排除；服务缺失时保留可用字段并注明 `omitted=unknown`，不猜测。快照是宿主注入的近似观测，不是模型自省、账单或真实任务结果；不读取隐藏思维链或密钥，不唤醒空闲代理；`hw=` 只含逻辑线程数与总内存；`net=` 只含探测状态、RTT、抖动与丢包，不含用户内容。

`net=` 的后台监视器使用 `lib/net-probe.js` 与同一缓存，对单个 TCP 端点做少量握手采样（默认 `api.deepseek.com:443`、3 次、间隔 120ms、超时 800ms、每 60 秒刷新），状态为 `ok`/`jittery`/`slow`/`down`，正常行约 28 字符。只发 TCP 握手，不发应用层载荷，不测带宽/DNS/代理或具体 API 健康；结果只是瞬时提示，不自动切模型或改路由。0.19.0 已移除独立的 `weiyang_net` 手动工具及相关测试，但 `./net-probe` API 保留。

## 免疫疤痕反射

`weiyang-immune` 通过 `tools/result` 观察最终工具结果，并以 `tools/pre-execute` 执行宿主侧阻断。只记录 DSH 标记为 `isError` 的失败；以“工具名 + 排序后的完全相同参数”的 SHA-256 摘要作为键。默认第 2 次相同失败后武装，下一次相同调用返回 `WEIYANG_SCAR_BLOCKED` 并暂停 2 分钟；成功调用清除疤痕，参数变化即视为不同调用。只保存短 id、工具名、错误码、截断错误文本与计数，默认 1 小时 TTL、每会话最多 64 条，全部在内存；重启或重建会话不保留，不跨会话继承。`weiyang_scar` 提供 `map`/`status`/`forgive`；`forgive` 只能指定 `all`、`id`、`tool` 之一。配置支持 `mode:"observe"` 只记录不阻断，以及阈值、冷却、TTL 与容量。

## 代谢估计与 observe-only 上下文

`./metabolism` 提供 `normalizeMetabolismConfig`、`createBurnModel`、`buildMetabolismFeatures`、`predictBurn`、`updateBurnModel`、`createMetabolismState`、`observeMetabolism` 与 `formatMetabolismReport`。每个 `groupKey` 有独立的后验：零均值先验、带遗忘与过程噪声的贝叶斯/RLS 权重、下一步预测区间。`floor` 是由动态需求区间定义的“下一步后保留余量”，`budget` 是当前余量与 `floor` 算出的下一步允许消耗区间，`zone` 比较预测消耗与预算；恶化立即、改善需连续确认。配置只接受估计/控制设置，拒绝 `floor`/`budgetTokens`/`maxTokens` 等键。

`weiyang-metabolism` 是只读 Host 适配器：读取 `tokenMeter.contextPressure` 与 `sessionProjections.tokenUsage` 累计量，以相邻累计量之差作为观测；用 `provider/model/preset/window` 分组。`observedTokens` 包含 `uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens`，是 token 用量估计，不是账单。`teamLoad`/`taskLoad`/`errorRate` 是可用服务的近似特征，缺失时显式列入 `missing`；`horizon` 固定为 1，`reserve` 无不确定性区间。首条只建基线（`n=0`），只有新的累计用量才更新；重载、路由或窗口改变会开新组/新基线；没有跨会话/跨重载持久化。输出只是模型步骤前按需注入的 `[META]` 行，不注册工具、不阻断、不限额、不清空上下文。

## 边界

所有计算、检查、PASS、估计与记录都是条件计算或自报，不是独立验证、真理裁决或任务效果证明。`weiyang_check` 的 `code:check run:true` 以当前 OS 用户执行、无沙箱，只用于受信输入。`weiyang-env-context` 只提供近似环境快照：token 数字是估算/上次 provider 报告，不是账单；`net=` 不是 SLA 或 API 健康证明；不唤醒空闲代理，也不构成独立验证。`weiyang-immune` 的疤痕是会话内、进程内的重复失败启发式：不验证根因、不保存完整参数、不跨重启，可能误伤条件已变化的合法重试；可豁免、改配置或设 `observe`。`weiyang-metabolism` 只注入 observe-only 估计行，不是用户配额或账单上限；未经真实会话校准或在线效果验证。`weiyang_watch` 只维护内存附件引用索引，不复制或删除 DSH 原始附件、不生成视频；智能补帧只恢复已从当前请求消息中消失的最近 1–2 帧，不判断相关性、不保证模型使用，且不会重注仅被 DSH `offloaded` 的图片；注入消息会持久化进会话日志并消耗视觉 token。详见 [FEATURES.md](FEATURES.md) 与 [TESTING.md](TESTING.md)。
