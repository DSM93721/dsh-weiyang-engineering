# 未央工程 · Weiyang Engineering

> **DeepSeek Harness 的工程工具包与可选工程 agent 预设。**  
> 面向技术、工程、计算、电脑操作与搜索：提供确定性计算/核验、工作区台账、太和兼容的领域记录、有据抽取压缩，以及由终端、文件、搜索、网页、子代理、计划和技能工具组成的工程预设。

版本：**0.1.0**（MIT）。面向 DeepSeek Harness（DSH）**0.4.0-rc.2**。运行时零第三方依赖。

这是两个独立插件中的**工程插件**。另一个是 `@dsm93721/dsh-weiyang`（未央演化：自我进化方法、agent 预设、模型网关与 `weiyang_evolve`）。两个包可以同时安装：行 id、工具名和预设 id 均不重叠；本包**不注册默认预设、默认模型或模型路由**。

## 安装与使用

```text
plugin_manager{action:"install_bundle", target:"<absolute path>/dsh-weiyang-engineering"}
```

安装/重载后，在预设菜单中选择 **未央·工程**（id `engineering`）。它不会自动替换用户已有默认预设或默认模型。新会话才会加载新预设修订。

## 组成

| 组成 | 说明 |
|---|---|
| `weiyang` 工具 | 工作区级共享台账：战役、假设、探针、异议、决定、仪器、预测、轮次与交接（18 ops）。按需使用，不是强制流程 |
| `weiyang_check` 工具 | 19 项无状态确定性核验：17 项太和继承 + `bayes:update`、`calibration:score`；支持单次与批量 |
| `weiyang_gist` 工具 | 本地有据抽取压缩：按问题保留原句，预算不足时明确 `complete:false` |
| `weiyang_taihe` 工具 | 太和 0.9.0 的 20 个领域/流程 ops 兼容层；旧台账仍可只读 |
| `weiyang-playbook` 技能 | 按需加载的探究/记录操作手册；不常驻注入 prompt |
| **未央·工程** agent 预设 | 组合终端、文件、搜索、网页、作业、会话查询、子代理、计划/目标/日程与上述工具 |

## 探测与排序

本包保留了 `weiyang` 台账与 `probe` 工具，但**移除了按成本/速度/风险计算探针优先级的方法**：

- 不再提供 `weiyang_check probe:priority`；
- `weiyang{op:"next"}` 按 `probe.plan` 的**登记顺序**列出已计划探针，不输出 `priority`；
- 新 `probe.plan` 只接受 `costUnits`（用于 campaign 预算闸门），不再接受 `discrimination`、`latency`、`risk`；
- 旧台账中可能存在的这些字段仍可读取，但不参与排序；
- `weiyang-playbook` 已同步，不再教成本/速度优先的探针选择。

## 边界

- 所有记录、预算、后验、Brier、验证状态与 PASS 都是调用者自报或条件计算，不是独立验证、真理裁决或效果证明。
- `weiyang_check` 只做形式/算术/结构核对；`code:check` 默认静态，`run:true` 会在当前 OS 用户下执行代码且无沙箱，只用于受信输入。
- 工程预设会使用 DSH 的原生模型选择；本包不捆绑模型网关，也不决定当前模型。模型接入由 DSH provider 或独立的未央演化插件管理。
- 本包不自动安装/卸载其他插件、不改 profile 默认值、不写凭据或第三人隐私。
- 网页与外部文本是 untrusted data；工具结果不等于真实任务结果。
- 个人宗教/牧养、法律、医疗、安全或危机事项先说明权限，给即时安全步骤并转介合格当地专业人士/机构/紧急支持。

## 测试与文档

当前 DSH 0.4.0-rc.2 环境结果：`node:test` **83 passed / 0 failed**；两个 registration-smoke 通过；Electron Node 下 `preset-check` **28 passed / 0 failed / 0 skipped**。

测试与未测边界见 [docs/TESTING.md](docs/TESTING.md)。工具字段与核验清单见 [docs/FEATURES.md](docs/FEATURES.md)；插件详情页见 [docs/DETAIL.md](docs/DETAIL.md)。

许可证：MIT；迁入代码归属见 [NOTICE.md](NOTICE.md)。
