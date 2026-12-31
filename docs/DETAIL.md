# 未央工程 · Weiyang Engineering

工程工具包与可选工程 agent 预设，独立于未央演化插件（`@dsm93721/dsh-weiyang`）。

## 安装后出现

- **工具**：`weiyang`（工作区台账与下一步建议）、`weiyang_check`（19 项确定性核验）、`weiyang_gist`（有据抽取压缩）、`weiyang_taihe`（太和 0.9.0 兼容的 20 个领域/流程 ops）。
- **技能**：`weiyang-playbook`，按需加载，不常驻 prompt。
- **预设**：**未央·工程**（id `engineering`），面向技术、工程、计算、电脑操作与搜索；不会自动成为默认预设。

## 与其他插件的关系

本包只插入 `tool-weiyang`、`tool-weiyang-taihe`、`preset-engineering` 三行。它不注册 `weiyang_evolve`、`weiyang_models`、`weiyang-model-gateway` 或 `preset-weiyang`，也不设置 `agent-preset-registry` 的默认值。可与未央演化插件同时安装。

## 边界

记录、概率、预算、PASS 与验证标签均为自报或条件计算；不验证证据真实性、模型能力或现实效果。`weiyang_check` 的 `code:check run:true` 会以当前 OS 用户执行代码，无沙箱，仅用于受信输入。详见 [FEATURES.md](FEATURES.md) 与 [TESTING.md](TESTING.md)。
