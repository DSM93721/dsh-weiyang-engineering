# 测试说明（工程工具插件）

## 命令

```text
node --test --test-concurrency=4 test/check.test.mjs test/tools.test.mjs test/env-context.test.mjs test/net-probe.test.mjs test/vision.test.mjs test/immune.test.mjs test/metabolism.test.mjs test/metabolism-host.test.mjs test/taihe/verify.test.mjs
node test/registration-smoke.mjs
node test/bundle-check.mjs
```

完整补丁加载检查在 DSH 的 Electron Node 下运行（`ELECTRON_RUN_AS_NODE=1`），普通 Node 会跳过 loader 层并显示 `SKIP`。

## 覆盖

- **`weiyang_check` 计算器**：`check.test.mjs` 覆盖 `bayes:update`、`calibration:score`、坏形状/范围与批量失败；`test/taihe/verify.test.mjs` 覆盖 17 项继承核验（精确算术/统计/单位/哈希/日期、逻辑与三段论、密码替换、引用核对、代码检查、claim gate、风险审计、团队规模、`inference:check`、change 透镜/差异、VERIFY_OPS 列表与未知 op）。`inference:check` 用例覆盖 wellFormed、反例计数、负例 witness、缺失/同一项等 defects。
- **`weiyang_watch` 与视觉自动化**：`vision.test.mjs` 覆盖配置默认值与非法值、image 块提取、捕获/去重/`maxFrames`/`maxFramesPerResult`/`maxBytes`/TTL 驱逐、日志回填与 `clear`、预设/子代理/禁用过滤、智能补帧只注入缺失的最近帧、不重注 active/offloaded、帧数与冷却上限及无 agent 降级；`tools.test.mjs` 覆盖注册面（仅 `weiyang_check`、`weiyang_watch`）、check 单次/批量/坏输入、watch 的 `map/status/watch/clear` 与渲染，以及 `tools/result` + `session/event` → 微任务 → `agent.inject` 的调度路径。
- **自动环境层**：`env-context.test.mjs` 覆盖 `weiyang:env` 注册参数、默认仅 `weiyang`、子代理过滤、`enabled`/`presets`/`includeSubagents`、压力/用量桶与缩放、`maxChars`/`optionalBudget`/`sensors`/`workspaceFiles`/`workspaceListThreshold`、缺服务降级与 `omitted=unknown`、粗粒度 `hw=` 的格式/缓存/隐私边界/关闭开关、`net=` 单行注入与 `network:false`/无样本时不出现、状态传感器（goal/plan/jobs/team/subagents）、事件反馈（tool call/result、turn、workspace/changes）与 reducer 健壮性、大工作区变化只报计数。
- **网络模块**：`net-probe.test.mjs` 覆盖 `normalizeNetOptions` 默认值与 host/port/samples/timeout/gap/refresh 边界、`probeNetwork` 的稳定/抖动丢包/慢/离线汇总阈值、`formatNetLine`/`formatNetSummary`、`createNetMonitor` 缓存、定时器 unref 与 dispose。0.19.0 已删除独立 `weiyang_net` 工具，因此不再有工具 map/probe/status 用例；`./net-probe` 模块与自动 `net=` 行保留。
- **免疫层**：`immune.test.mjs` 覆盖最终结果观察、`tools/pre-execute` 阻断、参数规范化与超长参数跳过、两次相同失败后拒绝、成功清除、参数变化不误伤、控制/取消错误不记录、预设/子代理过滤、`observe` 模式、TTL/容量驱逐、`weiyang_scar` 的 map/status/forgive 与清理。
- **代谢层**：`metabolism.test.mjs` 覆盖配置拒绝配额键、特征归一化、零行为先验学习、预测区间、首样本基线、floor/budget/zone、缺失信号显式报告、恶化立即与恢复确认、组独立与窗口重置；`metabolism-host.test.mjs` 覆盖行配置严格白名单、`weiyang:metabolism` 注册参数与缓存、仅新累计用量更新、路由/窗口切组、`teamLoad`/`taskLoad`/`errorRate` 映射、缺服务降级与 `[META]` 渲染。
- **注册与打包**：`registration-smoke.mjs` 断言 `inject=['tools']`、仅注册 `weiyang_check`/`weiyang_watch`、19 op 枚举、check 与 watch map/渲染、clean disposal。`bundle-check.mjs` 断言 4 条 Host 行、白名单行、默认配置、无 agent 预设/registry 默认/演化插件/旧 PNP 行、已删除模块与导出/CLI 不存在、运行时无第三方 import、locale/detail 元数据、技能 frontmatter 且不包含被删工具名。

## 当前结果

- 工作区 Node v26.15.0：`node:test` **73 passed / 0 failed**（9 个测试文件，`--test-concurrency=4`）。
- `registration-smoke.mjs`：通过（2 个工具，clean disposal）。
- DSH 0.4.0-rc.2 的 Electron Node 下 `bundle-check.mjs`：**52 passed / 0 failed / 0 skipped**（四条 Host 行）。
- 同工作区 `@dsm93721/dsh-weiyang`：34 项 `node:test` 通过；Electron Node 下 `split-check.mjs` **10 passed / 0 failed / 0 skipped**（行/工具/预设不重合，工程侧为 4 行/3 个工具）。
- 普通 Node 下运行 `bundle-check.mjs` 时 loader 层为 SKIP（31 passed / 0 failed / 1 skipped），这是预期；完整补丁解析结果以上述 Electron Node 行为准。

## 0.19.0 在线核对

记录见 [examples/live-0.19.0-verification.json](examples/live-0.19.0-verification.json)。对桌面 profile 执行 `plugin_manager{action:"set_bundle", target:"@dsm93721/dsh-weiyang-engineering", enabled:true}`，返回 `changed:false`、`application:"applied"`、无警告。随后：

- `weiyang_check{op:"math:eval", args:{expr:"2+2"}}` 返回 `{"value":"4"}`。
- `weiyang_check{op:"inference:check", ...}` 返回 `wellFormed:true`、`defects:[]`、`counterexampleCount:0`、`witness:{kind:"positive"}`。
- `weiyang_scar{op:"status"}` 正常响应（当前会话有 10 条既有的 `strikes=1` 内存疤痕），确认免疫行与控制工具仍运行。
- 调用已删除的 `weiyang_taihe{op:"map"}` 返回 `Error: unknown tool "weiyang_taihe"`；其余被删工具未逐个在线调用，由静态注册测试与 `bundle-check.mjs` 覆盖。
- 用 `read_image` 读取生成的 1×1 PNG（原始 68 字节；DSH 归一化副本 44 字节 image/webp，sha256 `e68bb6828d842a6c845223b2966aef7c28134491c003f940020e17ee8b06391d`）：`weiyang_watch{op:"status"}` 显示 `reel=1f/12 refs=44B ttl=300s`、`#1 age=3s source=read_image 1x1 44B`；`watch{args:{limit:1}}` 返回同一图片；`clear` 报告 `dropped=1`。图片仍在当前请求时未出现重复 `weiyang-visual` 注入。临时 PNG 检查后已删除；DSH 归一化附件保留在其附件存储中。
- 重载后当前会话继续收到 `[ENV]`（含 `net=`、`fb=`）与 `[META] observe-only` 行；这是当前会话的本地观察，不是独立传感器校准或计费证明。

## 未测与边界

- 未在真实 Windows/macOS 桌面长任务上做工程效果、成本或延迟对照；只验证当前 Windows 环境。
- `lib/taihe/inference.js` 在裁剪时因依赖排查删除后按原测试要求重建，并通过原 `taihe/verify.test.mjs` 的 `inference:check` 用例；未与 0.18.0 旧实现逐字节或逐分支比对。其余 17 项继承核验的 vendor/适配代码未改。
- 视觉记忆的在线核对仅用一张合成 1×1 PNG，验证“工具结果 → 帧登记 → status/watch/clear”；真实压缩触发的智能补帧、模型是否采用补入图片、offloaded 不重注、CUA 多帧截图、真实用户上传、长会话、不同模型路由的图片输入能力与视觉 token 成本均未在线演练（缺失判定/冷却/帧数/offloaded 由假会话单测覆盖）。`watch` 的图片回看由 DSH 图片管道处理，不保证模型理解或保留旧帧；自动删除的是内存索引，不删除 DSH 附件。
- 自动环境层的真实服务覆盖局限于当前会话观察到的 `[ENV]`/`net=`/`fb=` 与 `[META]` 行；goal/plan/team/jobs/workspace 等传感器在单测中用假服务/事件核对，未在当前重载后逐项在线演练；`tokenMeter` 数字的准确性、路由/窗口切换的短暂混合与不同预设/子代理对照未在线测量。工具软失败文本（未标 `isError`）不计入反馈。
- 免疫层本次只在线读取 `weiyang_scar status`，未重新演练“两次失败→阻断→豁免”的完整链路；该链路由 `immune.test.mjs` 与更早 0.10.0 在线记录覆盖。未度量误拦率、豁免成本或任务质量；疤痕只做相同失败的窄匹配，不验证根因，可能误伤条件已变化的合法重试。
- 代谢层未做新的在线轨迹核对、区间覆盖率或真实成本效果评估；其数字是 token 观测与后验估计，不是账单、配额或独立校准结果；`horizon=1`，无跨会话/跨重载持久化。
- 未在 macOS/Linux 实测环境层或网络采样；网络监测只针对单个端点的 TCP 握手（默认 `api.deepseek.com:443`），未测多地区/多端点、DNS/代理/防火墙、睡眠唤醒或长时稳定性，阈值未做误报率校准，也不自动切换模型或路由。
- 未验证 `weiyang_check` 输入事实、来源真实性、`wellFormed` 与命题真值的关系；`code:check{run:true}` 会以当前 OS 用户执行、无沙箱，只适用于受信输入。`claim:gate`、`risk:audit`、`team:plan`、`inference:check` 等只做形式/启发式检查，不是专业裁决。
- 未删除也不应删除既有 `.dsh/weiyang/`、`.dsh/taihe/`、`.pnp-lab/` 记录或 DSH 附件；本次只删除插件代码、测试与文档，不验证这些旧数据的可恢复性（旧工具已移除）。
