# 变更记录

## 0.1.0 — 2026-12-31

- 从 `@dsm93721/dsh-weiyang` 拆出工程工具包与可选工程预设，作为独立 DSH bundle。
- 保留 `weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_taihe` 与 `weiyang-playbook` 技能。
- 移除按成本/速度/风险自动计算探针优先级的方法；`next` 改为 `probe.plan` 登记顺序；移除 `probe:priority` 核验；`probe.plan` 不再接受 `discrimination`、`latency`、`risk`。
- 工程预设 `engineering` 组合终端、文件、搜索、网页、子代理、计划、目标、日程与工程工具；不设置默认预设/模型，不与未央演化插件行重合。
- 不再常驻注入旧探究 guidance。
