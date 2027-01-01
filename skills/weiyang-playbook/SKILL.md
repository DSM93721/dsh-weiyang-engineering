---
name: weiyang-playbook
description: 未央识神精简操作手册：自动环境快照、短期视觉记忆与智能补帧、会话级免疫疤痕反射、observe-only 代谢估计，以及保留的太和 0.9.0 计算器 weiyang_check。用于理解自动层和按需调用计算器或回看帧；不再覆盖已移除的台账、验证计划、旧太和领域记录或 P/NP 实验台。
---

# 未央识神操作手册（自动化版）

本手册只覆盖当前保留的功能。所有计算、检查、PASS、预算与估计都是条件性形式结果或自报，不是独立验证、真理裁决或任务效果证明。

## 1. 自动层（不需要模型主动调用）

- **环境快照**：只在 `preset=weiyang` 的非子代理会话中，宿主在每步注入受限 `key=value` 快照；包含路由、上下文压力、用量桶、粗粒度硬件提示 `hw=`、低频 `net=`、目标/计划/后台任务/团队/子代理/工作区/工具反馈。`net=` 来自后台 TCP 握手采样（单行 `net=ok|jittery|slow|down`），只是瞬时线索，不证明具体模型 API 健康，也不会自动切换路由。缺少某行时不要假装看到了数字。
- **短期视觉记忆与智能补帧**：自动登记当前会话工具结果与用户消息中的真实 `image` 块（如 `read_image`、CUA 截图），只保存 DSH 附件引用，不复制字节、不落盘、不生成图片，默认 5 分钟/12 帧/24 MiB 后过期。默认 `autoInject`：只有最近 1–2 帧已从当前请求消息中消失（例如被压缩移除）时，才通过 `agent.inject()` 把说明文本和图片块补到下一步；每帧每次内存生命周期最多一次、冷却 30 秒。仍在请求中或仅被 DSH 标记 `offloaded` 的图片不会自动重注入。注入会写入会话日志并消耗视觉 token；`agent.inject()` 不唤醒空闲代理。
- **免疫疤痕反射**：`weiyang-immune` 只观察 `preset=weiyang` 会话中 DSH 标记 `isError` 的工具结果；同一工具 + 完全相同参数连续失败达到阈值后，下一次相同调用会被宿主阻断（`WEIYANG_SCAR_BLOCKED`）。疤痕只在内存、默认 1 小时 TTL；成功会清除。需要查看或豁免时调用 `weiyang_scar{op:"status"|"forgive"}`，`forgive` 的 `args` 只给 `all`/`id`/`tool` 之一。阻断是窄反射，不是根因验证；被阻断后先改变做法或检查条件，不要原样重试。
- **代谢观察**：`weiyang-metabolism` 只注入一行 observe-only 的预算/下限/区间/zone 估计，用于提醒压力；不设限额、不阻断、不持久化、不代表真实计费，也不自动改模型。

自动层的开关都在 `cordis.patch.yml` 的对应 Host 行配置里；自动视觉的配置在 `tool-weiyang.config.vision`。自动层默认只作用于 `weiyang` 预设、排除子代理。

## 2. `weiyang_check`：保留的确定性计算器

19 个 op，可单调用 `{op,args}` 或批量 `{jobs:[{op,args}]}`（最多 50 项）：

- 贝叶斯/校准：`bayes:update`、`calibration:score`。
- 数学：`math:eval`、`math:stats`、`math:unit`、`math:int`、`math:hash`、`math:date`。
- 逻辑与文本/代码：`logic:check`、`logic:syllogism`、`cipher:substitution`、`cite:check`、`code:check`。
- 审计辅助：`claim:gate`、`risk:audit`、`team:plan`、`inference:check`、`change:lens`、`change:diff`。

使用边界：

- 只计算或检查调用者给定的输入、区间、形式、事实或自报结果；不验证输入概率、证据、来源或结论真实性。
- `code:check` 默认只做静态检查；`run:true` 会在当前 OS 用户下执行代码/子进程、无沙箱，仅用于受信开发检查。
- `claim:gate` 缺项只能得到 `INCONCLUSIVE`；`team:plan` 只是团队规模的启发式；`inference:check` 只查比量形式；`risk:audit` 不能覆盖最坏情况；`bayes:update`/`calibration:score` 只做给定区间/样本的算术。

## 3. `weiyang_watch`：视觉记忆的控制与回看

`weiyang_watch` 是自动视觉记忆的控制面，可选操作：

- `map`：查看说明，无需会话。
- `status`：查看当前会话的帧数量、来源、尺寸、字节与年龄，不返回图片。
- `watch{args:{limit?}}`：显式回看最近 N 帧（1–6，默认 3），返回文字说明和图片块；需要当前模型路由支持图片输入，并消耗视觉 token。
- `clear`：清空当前会话短期帧，并阻止此前的日志帧回填。

自动删除的是识神自己的内存帧索引，**不删除 DSH 原始附件**；会话日志是回放真相源。`web_search` 本身只返回文本来源，不产生图片帧。

## 4. 工具与自动层之外

- 没有共享探究台账、验证计划/命令执行器、旧太和领域/流程记录、P/NP 实验台或独立的网络探测/gist 工具；这些不再由本插件提供。
- 不注册 agent 预设、不修改默认预设或默认模型、不写凭据、不自动安装或重载插件。
- 不把模型生成、自报结果、单次小样本或形式 PASS 当作独立验证。涉及个人危机、医疗、法律、安全等事项时，按专业边界处理，不记录凭据或第三人隐私。
- 工具报错先看输入、范围和权限；`WEIYANG_SCAR_BLOCKED` 表示同一失败调用被窄反射阻断，应检查条件或显式豁免，而不是换名绕过。
