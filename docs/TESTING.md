# 测试说明（工程插件）

## 命令

```text
node --test test/engine.test.mjs test/check.test.mjs test/tools.test.mjs test/concurrency.test.mjs test/taihe/engine.test.mjs test/taihe/verify.test.mjs test/taihe/tools.test.mjs test/taihe/gist.test.mjs
node test/registration-smoke.mjs
node test/taihe/registration-smoke.mjs
node test/preset-check.mjs
```

完整预设/补丁加载检查在 DSH 的 Electron Node 下运行（`ELECTRON_RUN_AS_NODE=1`），普通 Node 会跳过 loader 层并显示 `SKIP`。

## 覆盖

- 18 个未央 op 的 schema、生命周期、预算、异议、决定、预测、仪器与交接；
- 已移除的探针优先级方法：`next` 按登记顺序、无 `priority` 输出、旧字段仍可读但不参与计算、`probe.plan` 拒绝旧字段；
- 19 项核验（17 项太和继承 + 2 项未央）与批量失败处理；
- 太和兼容 20 ops、旧台账只读、`legacySessionId`；
- 台账锁、并发写入、幂等、损坏/越界/符号链接拒绝、凭据形态拒绝；
- 工程插件注册 smoke、预设行与两个包行 id 不重叠检查（`preset-check` 在 loader 可用时检查）。

当前结果（DSH 0.4.0-rc.2 / Electron Node）：`node:test` **83 passed / 0 failed**；`registration-smoke.mjs` 与 `taihe/registration-smoke.mjs` 通过；`preset-check.mjs` **28 passed / 0 failed / 0 skipped**。

## 未测

- 未在真实 Windows/macOS 桌面任务上做工程行为对照或成本/延迟测量；
- 未验证 `weiyang_check` 的输入事实、来源真实性或模型输出质量；
- 未验证与未央演化插件同时安装后的全部运行时交互；只验证了 manifest/patch 行、工具名和预设 id 不重合；
- 未验证个人/危机事项的专业判断。
