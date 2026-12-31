# 未央工程功能说明

适用范围：`@dsm93721/dsh-weiyang-engineering@0.1.0`。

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

## 2. 预设：未央·工程

id `engineering`，order 8，可选但**非默认**。组合：

- 终端/文件/搜索/网页：`tool-pwsh`（Windows）/`tool-bash`、`tool-fs`、`tool-fs-search`、`tool-web`；
- 作业、会话查询、子代理、计划模式、目标与日程、todo、问用户、present、cordis、插件管理、技能；
- `tool-weiyang` 与 `tool-weiyang-taihe` 提供的四个工具；
- `weiyang-playbook` 技能目录（`skill-filesystem` + `tool-skill`）；
- 不包含 `weiyang-model-gateway`、`weiyang_evolve`、`tool-weiyang-flow` 或其他演化插件行。

## 3. 与未央演化插件的分工

| 能力 | 本包（工程） | `@dsm93721/dsh-weiyang`（演化） |
|---|---|---|
| 工具 | `weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_taihe` | `weiyang_evolve`、`weiyang_models` |
| 预设 | `engineering` | `weiyang` |
| 模型路由 | 不提供；使用 DSH 现有选择 | `weiyang-model-gateway`（`weiyang` route） |
| 方法重心 | 工程任务、计算、验证与电脑操作 | 自我进化方法：blueprint → 新插件/预设/运行时 → 下一代 |

两个包的 Host 行 id、工具名、预设 id 不重合，可独立安装。本包不设置 profile 默认预设。

## 4. 边界

自报记录、条件计算、自报 PASS 不是独立验证；`weiyang` 台账不自动迁移太和旧记录；工具不联网（除外部网页工具与 `code:check run` 等显式动作）。详见 [TESTING.md](TESTING.md)。
