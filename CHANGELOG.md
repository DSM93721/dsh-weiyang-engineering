# 变更记录

## 0.19.0 — 2027-01-01

**定位调整：** 从“工程工具全集”裁剪为自动化优先插件。保留 4 条 Host 行与 3 个工具；删除非自动化工具、领域台账、验证运行器与研究实验台。版本 0.18.0 → 0.19.0。

### 保留

- 自动视觉记忆与默认智能补帧（`tool-weiyang` / `lib/vision.js` / `weiyang_watch`）：只保存 DSH 附件引用，不复制字节、不落盘、不删 DSH 附件；默认 5 分钟/12 帧/24 MiB；只把已从当前请求消失的最近 1–2 帧经 `agent.inject()` 补到下一步，不重注 `offloaded` 图片，每帧一次、冷却 30 秒。
- 自动环境层 `weiyang-env-context`（`lib/env-context.js`）：默认仅 `preset=weiyang`，注入路由、压力/用量、粗粒度 `hw=`、`net=`、目标/计划/后台任务/团队/子代理/工作区/工具反馈。
- observe-only 代谢层 `weiyang-metabolism`（`lib/metabolism.js` + `lib/metabolism-host.js`）：只注入估计行，不阻断、不落盘、不设配额。
- 会话级免疫反射 `weiyang-immune` 与控制工具 `weiyang_scar`（`lib/immune.js`）：相同工具 + 完全相同参数重复失败后的窄阻断，可查看/豁免、可选 `observe`。
- 太和 0.9.0 计算器 `weiyang_check`：保留 17 项继承核验 + `bayes:update`/`calibration:score`，共 19 项，支持单次与批量。依赖的 `lib/taihe/verify/**`、`lib/taihe/inference.js`、`lib/calc.js`、`lib/schema.js`、`lib/validate.js` 保留；`./net-probe` 模块保留供环境层自动采样。
- 精简 `weiyang-playbook` 技能，只描述当前功能。

### 删除

- `weiyang` 工作区探究台账（18 ops）、`lib/store.js`、`lib/engine.js` 中的 ledger 实现、ledger schema 与测试（`engine.test.mjs`、`concurrency.test.mjs`、`lock-child.mjs`）。
- `weiyang_verify` 验证计划/项目闸门、`lib/verify/**`、`bin/weiyang-verify.js`、`test/verify/**`、相关示例计划与文档。
- `weiyang_taihe` 的 20 个领域/流程 ops 及 `lib/taihe/` 下对应引擎/存储/schema/入口与 `test/taihe/**` 中除 verifier 外的测试。
- `pnp_lab`、`pnp_lfp`、`pnp_circuit`、`lib/pnp/**`、`test/pnp/**`、`tool-weiyang-pnp` 行。
- `weiyang_gist` 与 `lib/taihe/gist.js`、`test/taihe/gist.test.mjs`。
- `weiyang_net` 独立工具（`map`/`probe`/`status`）与工具级测试；网络模块与自动 `net=` 行保留。
- `docs/examples/` 旧在线记录与计划示例、`research/`；发布补丁由六行缩为四行（删除 `tool-weiyang-taihe`、`tool-weiyang-pnp`）。
- `package.json` 移除 `bin`、`./verify`、`./taihe`、`./pnp`、`./engine`、`./store`、`./schema` 导出与相关关键词/脚本入口；补丁仍不注册预设、不改默认预设/模型/路由。

### 裁剪中重建的依赖

- 删除 `lib/taihe/inference.js` 后测试发现 `lib/taihe/verify/index.mjs` 的 `inference:check` 仍依赖它，因此重建了该文件；它通过原有 `test/taihe/verify.test.mjs` 的 `inference:check` 用例（wellFormed、反例计数、负例 witness、缺失/同一项 defects）。未与 0.18.0 旧实现逐字节比对。`./net-probe` 同样因环境层依赖而保留并已在文档中说明。

### 测试与在线核对

- 测试：Node v26.15.0 下 `node:test` **73 passed / 0 failed**（9 个文件）；`registration-smoke.mjs` 通过（2 个工具）；Electron Node 下 `bundle-check.mjs` **52 passed / 0 failed / 0 skipped**（4 条 Host 行；已删除模块/导出/CLI/旧行不存在，技能无被删工具名）。同工作区 `dsh-weiyang` 34 项 `node:test` 与 Electron `split-check.mjs` 10 项通过。
- 在线：桌面 profile `plugin_manager set_bundle` 返回 `enabled:true`、`changed:false`、`application:"applied"`、无警告。重载后 `weiyang_check` 的 `math:eval` 返回 `{"value":"4"}`，`inference:check` 返回 `wellFormed:true`/无 defects；`weiyang_scar status` 正常；`weiyang_taihe{op:"map"}` 返回 `Error: unknown tool "weiyang_taihe"`。用 `read_image` 读取 1×1 PNG 后 `weiyang_watch status` 显示 `reel=1f/12 refs=44B ttl=300s`、`source=read_image 1x1`，`watch` 返回同一图片，`clear` 丢弃 1 帧；图片仍在请求中时无重复补帧。记录见 [docs/examples/live-0.19.0-verification.json](docs/examples/live-0.19.0-verification.json)。
- 未在线逐个调用其他被删工具，也未重新演练真实压缩触发、offloaded 不重注、完整免疫阻断链路或代谢/环境全部传感器；由单元/调度测试与静态核对覆盖。未删除任何旧台账、旧太和会话记录、`.pnp-lab/` 数据或 DSH 附件。

### 此前版本

0.1.0–0.18.0 的功能沿革（探究台账、验证计划、太和领域记录、PNP 实验台、方法台、网络探测、自动环境/代谢/免疫层与视觉记忆）保留在项目版本历史中；其中未被 0.19.0 保留的部分已停止维护。
