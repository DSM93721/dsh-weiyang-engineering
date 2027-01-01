# 未央识神 · Weiyang Shishen

> **DeepSeek Harness 的自动化优先工程插件：保留自动环境快照、短期视觉记忆与智能补帧、会话级免疫疤痕反射、observe-only 代谢观测，以及太和 0.9.0 的确定性计算器。**

版本：**0.19.0**（MIT）。面向 DeepSeek Harness（DSH）**0.4.0-rc.2**。运行时零第三方依赖。

0.19.0 做了一次大幅裁剪：保留自动化的四条 Host 行和计算器 `weiyang_check`，删除工作区探究台账 `weiyang`、验证计划/项目闸门 `weiyang_verify` 及其 CLI、太和 20 个领域/流程 ops `weiyang_taihe`、三个 P/NP 实验台 `pnp_lab`/`pnp_lfp`/`pnp_circuit`、有据压缩 `weiyang_gist`，以及独立的网络探测工具 `weiyang_net`。**`lib/net-probe.js` 仍保留**，因为 `weiyang-env-context` 的自动 `net=` 采样依赖它。补丁由六行缩为四行。删除工具不会删除已有 `.dsh/weiyang/`、`.dsh/taihe/` 或 DSH 附件。

这是两个独立插件中的**工程插件**。另一个是 `@dsm93721/dsh-weiyang`（未央元神：演化、表观层与模型网关）。两个包可以同时安装：Host 行 id 与工具名不重合；本包不注册预设，也不设置默认预设/模型。

GitHub 源：<https://github.com/DSM93721/dsh-weiyang-engineering>。发布树只包含源码、文档、测试与精简技能；本地台账/附件等由 `.gitignore` 排除，不随仓库发布。

## 安装与使用

```text
plugin_manager{action:"install_bundle", target:"<absolute path>/dsh-weiyang-engineering"}
```

安装/重载后，当前 profile 中可用的工具只有：

- `weiyang_check`：无状态确定性计算器（19 项）。
- `weiyang_watch`：短期视觉记忆的控制与回看入口（自动登记与智能补帧由同一 Host 行后台运行）。
- `weiyang_scar`：当前会话免疫疤痕的查看与显式豁免。

**模式/预设菜单不会新增条目**。本包不改默认预设或默认模型；已有会话是否需要新建会话才能看到工具变化，以 DSH 的加载结果为准。

自动层默认只在 `preset=weiyang`、非子代理会话中生效：`weiyang-env-context`、`weiyang-metabolism`、`weiyang-immune` 与视觉自动登记/智能补帧。其他预设不会收到自动快照或代谢行，也不会被免疫层记录/拦截。Host 工具本身与所选预设无关。

## 组成

| 组成 | 说明 |
|---|---|
| Host 行 `tool-weiyang` | 注册 `weiyang_check` 与 `weiyang_watch`；监听工具结果与会话事件，维护短期视觉帧并执行智能补帧 |
| Host 行 `weiyang-env-context` | 自动注入 `weiyang:env`：路由、轮次、上下文压力/用量桶、粗粒度硬件、低频 `net=`，以及目标/计划/后台任务/团队/子代理/工作区/工具反馈；受 `maxChars` 与 `optionalBudget` 限制 |
| Host 行 `weiyang-metabolism` | 0.12.0 起：observe-only 在线贝叶斯代谢观测；按 `provider/model/preset/window` 分组，只注入 `[META]` 的 floor/budget/zone 行，不阻断、不落盘 |
| Host 行 `weiyang-immune` | 观察最终工具结果；同一工具 + 完全相同参数重复失败达到阈值后，由宿主侧阻断下一次相同调用；只存在会话内存；注册 `weiyang_scar` 供查看/豁免 |
| `weiyang_check` | 19 项无状态确定性计算/核验：17 项继承太和 0.9.0（math/logic/cipher/cite/code/claim/risk/team/inference/change）+ `bayes:update`、`calibration:score`；支持单次与 `jobs` 批量（最多 50 项） |
| `weiyang_watch` | `map`/`status`/`watch`/`clear`；`watch` 把最近帧作为图片内容块返回；自动登记与智能补帧在后台运行 |
| `weiyang_scar` | `map`/`status`/`forgive`；`forgive` 只接受 `all`/`id`/`tool` 之一 |
| 纯模块 `./metabolism` | 在线贝叶斯代谢估计；由 `weiyang-metabolism` 调用，没有固定配额配置 |
| Node API | `./check`、`./calc`、`./net-probe`、`./vision`、`./env-context`、`./immune`、`./metabolism`、`./metabolism-host`；不再提供 CLI |
| `weiyang-playbook` 技能 | 按需加载的精简操作手册，覆盖自动层、`weiyang_check`、`weiyang_watch`、`weiyang_scar`；不常驻 prompt |
| agent 预设 | **无**。不插入 `@deepseek-ai/dsh-agent-preset`，不提供 persona，也不注册终端/文件等原生工具 |

需要终端、文件、网页、计划或子代理能力时，使用当前 profile 中自带这些能力的预设；工程工具在这些预设中同样可用。

## 自动视觉记忆与智能补帧

`tool-weiyang` 监听 `tools/result`（最终内容与 `additionalContexts`）和 `session/event` 的 `user/message`，从嵌套内容中提取有效 `{type:"image", attachment}`，登记为按时间排序的短期视觉帧。它只保存 DSH `ImageAttachmentRef`，**不复制字节、不写磁盘、不生成图片、不删除 DSH 原始附件**。

默认配置位于 `tool-weiyang.config.vision`：

```yaml
enabled: true
presets: [weiyang]
includeSubagents: false
ttlMs: 300000              # 5 分钟
maxFrames: 12
maxBytes: 25165824         # 24 MiB
maxFramesPerResult: 4
maxSessions: 32
backfillEvents: 300
autoInject: true
autoInjectFrames: 2        # 1–2
autoInjectCooldownMs: 30000
```

- 相同 `attachmentId` 只登记一次；超限从最旧帧开始移除；过期帧由访问时清理与后台 unref 定时器移除。
- 首次 `status`/`watch` 可从会话日志最近 `backfillEvents` 条事件回填 TTL 内的图片（通过 `tool/call` 映射来源工具）；`clear` 后在当前实例内阻止旧日志回填（重载后可按 TTL/窗口再次回填）。
- **智能补帧**：在 `tool/result`、`user/message`、`step/start`、`image/offload` 事件后的微任务里，对照 `session.deriveMessages()` 中仍存在的 image 块（包括 DSH 标记 `offloaded:true` 的），只把最近 `autoInjectFrames` 帧中**完全不在当前请求消息里**的帧，通过 live agent 的 `agent.inject()` 送入下一步。注入消息是 `source.kind="weiyang-visual"`、`form="notice"` 的 user 消息，包含简短说明和图片块。
- 仍在请求中或仅被 DSH 标记 `offloaded` 的图片不会自动重注（`image/offload` 是路由图片上限导致的省略，重注可能再次触发 `IMAGE_OFFLOAD_REQUIRED`）；每帧每次内存生命周期最多自动补一次；同一会话冷却 `autoInjectCooldownMs`。
- `agent.inject()` 不唤醒空闲代理，注入消息等待下一次被接纳的步骤；它会写入会话日志并消耗视觉 token。
- `weiyang_watch` 的 `watch{args:{limit:1–6,默认3}}` 返回最近 N 帧的“说明文本 + image 内容块”；`status` 返回紧凑帧列表；`clear` 丢弃当前会话短期帧。`watch` 需要当前模型路由支持图片输入；`web_search` 本身只返回文本来源，不生成图片帧。

## 自动环境、代谢与免疫

- **`weiyang-env-context`**：通过 `ctx.systemPrompt.context()` 注册 `weiyang:env`，只对 `preset=weiyang` 生效。基础层包含 `[ENV]`、`turn`、`ctx`、`window`、`usage`、`hw`（逻辑线程数/总内存，不含型号/主机名）与 `note`；可选行按效用优先级（`fb` > `net` > `plan` > `jobs` > `goal` > `ws` > `team` > `sub`）在 `optionalBudget`（默认 220 字符）内注入。`net=` 来自后台低频 TCP 握手采样（同一 `lib/net-probe.js`），只测连接时延、不发载荷，不证明具体模型 API 健康，也不自动切路由。服务缺失时显式 `omitted=unknown`，不猜测；不读取隐藏思维链或密钥。
- **`weiyang-metabolism`**：读取 `tokenMeter` 压力与 `sessionProjections.tokenUsage` 增量及可选团队/任务/错误特征，只注入 `[META] observe-only; no-quota; budget=next-step range; …` 行。它是估计值，不是账单、配额或模型自省；不阻断、不限额、不持久化，`horizon=1`。
- **`weiyang-immune`**：只记录 DSH 标记 `isError` 的工具结果；以“工具名 + 排序后的完全相同参数”的 SHA-256 摘要为键，默认第 2 次相同失败后武装，下一次相同调用返回 `WEIYANG_SCAR_BLOCKED`（冷却默认 2 分钟）；成功调用清除；参数变化即不同调用。默认 1 小时 TTL、每会话最多 64 条、只在内存；`mode:"observe"` 只观察不阻断。`weiyang_scar` 的 `status` 可查看，`forgive` 可显式豁免。它是窄反射，不验证根因，不记录完整参数，也不跨重启。

## `weiyang_check`：保留的确定性计算器

17 项继承太和 0.9.0：`math:eval`、`math:stats`、`math:unit`、`math:int`、`math:hash`、`math:date`、`logic:check`、`logic:syllogism`、`cipher:substitution`、`cite:check`、`code:check`、`claim:gate`、`risk:audit`、`team:plan`、`inference:check`、`change:lens`、`change:diff`。另加未央的 `bayes:update`、`calibration:score`。

- 单调用 `{op,args}` 或批量 `{jobs:[{op,args}]}`（1–50 项；任一项失败则顶层 `ok:false` 并给出逐项 `ok/err`）。
- 只做给定输入下的确定性计算/形式核对，不验证输入概率、证据、来源或结论真实性；`inference:check` 只查比量形式（宗、因、遍充依据与例子中的反例），`wellFormed` 只表示给定形式没有被发现缺陷。
- `code:check` 默认只做静态检查；`run:true` 会在当前 OS 用户下执行代码/子进程、无沙箱，仅用于受信开发检查。
- `cite:check` 读取 `source.path` 时限制 ≤2 MiB；`math:*` 输入有界；`claim:gate` 缺项只能 `INCONCLUSIVE`；`risk:audit` 不能忽略灾难性最坏情况；`team:plan` 只是启发式。

## 边界

- 所有计算、检查、PASS、估计与记录都是条件计算或自报，不是独立验证、真理裁决或任务效果证明。
- 自动层只做观察、索引、提示和窄反射：不自动写共享台账、不自动生成审计/审批、不自动执行命令、不自动改模型路由、不删除 DSH 附件。
- 视觉索引在插件卸载或进程重启后清空；自动删除的是识神自己的内存帧索引，DSH 附件仍按 DSH 自身策略保留。
- `net=` 是瞬时 TCP 握手观测，不是带宽/DNS/代理/模型 API 健康证明；`metabolism` 是观测估计，不是账单上限；`immune` 的疤痕可能误伤条件已变化的合法重试，可豁免或改为 `observe`。
- 本轮 0.19.0 删除的仅是插件能力与相关文档/测试；不清理任何既有工作区台账、旧太和会话记录或 DSH 附件。需要清理由用户另行决定。

## 测试

当前工作区 Node v26.15.0 下 `node:test` **73 passed / 0 failed**；`test/registration-smoke.mjs` 通过（2 个工具）；DSH 0.4.0-rc.2 的 Electron Node 下 `test/bundle-check.mjs` **52 passed / 0 failed / 0 skipped**（四条 Host 行，无预设/模型行）。详细覆盖与未测范围见 [docs/TESTING.md](docs/TESTING.md)，完整字段见 [docs/FEATURES.md](docs/FEATURES.md)。同工作区 `dsh-weiyang` 的 34 项测试与跨插件 `split-check` 通过。

## 许可

MIT。太和与 superop 继承部分的说明见 [NOTICE.md](NOTICE.md) 与 [lib/taihe/verify/NOTICE.md](lib/taihe/verify/NOTICE.md)。
