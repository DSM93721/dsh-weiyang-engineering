# 测试说明（工程工具插件）

## 命令

```text
node --test --test-concurrency=4 test/engine.test.mjs test/check.test.mjs test/tools.test.mjs test/concurrency.test.mjs test/verify/runner.test.mjs test/verify/cli.test.mjs test/method/method.test.mjs test/env-context.test.mjs test/immune.test.mjs test/metabolism.test.mjs test/metabolism-host.test.mjs test/taihe/engine.test.mjs test/taihe/verify.test.mjs test/taihe/tools.test.mjs test/taihe/gist.test.mjs test/pnp/lab.test.mjs test/pnp/lfp.test.mjs test/pnp/circuit.test.mjs
node test/registration-smoke.mjs
node test/taihe/registration-smoke.mjs
node test/pnp/registration-smoke.mjs
node test/bundle-check.mjs
```

完整补丁加载检查在 DSH 的 Electron Node 下运行（`ELECTRON_RUN_AS_NODE=1`），普通 Node 会跳过 loader 层并显示 `SKIP`。

## 覆盖

- 18 个未央 op 的 schema、生命周期、预算、异议、决定、预测、仪器与交接；
- 已移除的探针优先级方法：`next` 按登记顺序、无 `priority` 输出、旧字段仍可读但不参与计算、`probe.plan` 拒绝旧字段；
- 19 项核验（17 项太和继承 + 2 项未央）与批量失败处理；
- 自动验证计划：计划校验/拒绝保留键与无效断言、路径断言操作符、必需检查失败传播到判据、可选检查仅产生 warning、证据文件哈希/越界限制、审阅 approve/reject/abstain、命令未授权阻塞与 `--allow-commands` 执行、非零命令退出、custom 处理器与缺失处理器阻塞、PNP 检查种类、报告/计划哈希；0.14.0 增加 `numeric-repro` 示例（未授权 `blocked`、授权后 `passed`、篡改哈希后 `failed`）、`stdoutSha256` 覆盖完整字节流（输出超过 16 KiB、显示被截断时哈希仍与全文一致）以及 `variant` 只允许用于 `example` 的用例；
- 编码项目闸门（0.9.0）：`discover` 识别 Node 脚本（test/lint/build，忽略不安全脚本名）与 pytest/Go，且不执行命令；`gate` 在 `allowCommands:false` 时阻塞且不执行，`allowCommands:true` 时单次运行并返回紧凑 passed/failed、退出码与失败 tail；未知 check id、空项目、越出工作区的 cwd、把 gate 字段误用于 run 均拒绝；
- 工程哲学方法台：26 张方法卡（20 张历史 + 6 张实践来源）/7 家族/10 审计字段的完整性、阶段与关键词择选、显式方法覆盖与未知 ID 拒绝、紧凑 `brief`、只检查结构字段的 `audit`、`explain` 别名、非法输入；新增实践卡可选性测试；注册 smoke 与工具测试覆盖 `weiyang_method`；
- 自动环境反馈层（0.8.0）：`weiyang:env` 注册参数、默认仅 `weiyang` 预设、子代理过滤、`presets:['*']`/`includeSubagents` 开关、压力与用量桶、用量桶随量级放大、缺 `tokenMeter`/`sessionProjections` 降级、`maxChars`/`optionalBudget`/`enabled`/`sensors`/`workspaceFiles`/`workspaceListThreshold`、非法配置、未呈现字段不猜测；状态传感器（goal/plan/jobs/team/subagents）与事件反馈（tool/call→tool/result、turn/start/end、workspace/changes）分别用假服务和事件序列测试；事件 reducer 对缺字段健壮；可选信号按效用顺序受独立预算与总预算约束；大工作区变化只报计数不列长路径；0.13.0 增加 `hw=` 粗粒度硬件提示（逻辑线程数/总内存）的格式、探测、缓存、隐私边界（不含 CPU 型号/主机名/负载）与 `hardware:false` 开关用例；
- 免疫疤痕反射（0.10.0）：`tools/result` 观察最终结果、`tools/pre-execute` 阻断；参数规范化（键顺序不影响键）、超长参数跳过；两次相同失败武装后第三次拒绝、参数变化不误伤、成功清除、控制/取消错误不记录；`presets`/`includeSubagents` 过滤；`observe` 只记录；TTL 与 `maxScars` 驱逐；`weiyang_scar` 的 map/status/forgive（all/id/tool 唯一选择、无误伤）；`apply` 注册/清理、禁用时不安装钩子；在线重载后以当前模型重复读取同一缺失文件触发了一次真实阻断；
- 代谢估计纯模块（0.11.0）：`normalizeMetabolismConfig` 只接受估计/控制设置并拒绝 `floor`/`budgetTokens`/`maxTokens` 等配额键；特征构造与 0–1 限值；零行为先验下的在线权重学习、预测区间收窄与 horizon 标度；首样本只建立基线、后续观测才更新；`floor`/`budget`/`burn` 随状态变化；可选余量区间与超容量报告；缺失信号显式列出；`zone` 恶化立即、改善需连续确认；组间后验独立、窗口变化只重置该组；`formatMetabolismReport` 的 `[META]` 行；
- 代谢 observe-only Host 行（0.12.0）：Host 行配置只接受 `enabled`/`presets`/`includeSubagents` 并拒绝配额键；注册 `weiyang:metabolism`（order 240、required false、interpolate false）；默认仅 `weiyang`、子代理过滤、`presets:['*']`/`includeSubagents`/`enabled:false`；首条观测只建基线（`n=0`），新的累计用量才使 `n` 递增，同签名的重复组装返回缓存行；路由/窗口改变开新组并重置用量基线；`teamLoad`/`taskLoad`/`errorRate` 的 0–1 特征映射；工具失败/调用事件与轮次重置；`tokenMeter`/`sessionProjections`/agent 缺失时返回空行或显式 `missing`；`[META] observe-only; no-quota; budget=next-step range; …` 渲染；apply 注册/清理；
- 验证 CLI：`example`/`validate`/`run`、stdin 计划、`--out` 报告、退出码 0/2/3、明确错误输出；
- 太和兼容 20 ops、旧台账只读、`legacySessionId`；
- 台账锁、并发写入、幂等、损坏/越界/符号链接拒绝、凭据形态拒绝；
- 工程插件注册 smoke、补丁插入三个工具行、两个自动上下文行（环境与 observe-only 代谢）与一个免疫反射行、不插入任何 agent 预设行、不修改 `agent-preset-registry`、不与未央演化插件行或旧独立 PNP 行重合（`bundle-check.mjs` 在 loader 可用时检查）；
- PNP Lab：v1 台账兼容、主张/链接/等价类/环/障碍标记、只读不建目录、损坏台账与符号链接拒绝、危险 ID、并发/跨进程写入不丢已确认记录；0.14.0 增加 `parts`/`review`/`scripts` 与 `claim_review`、`proved` 闸门（claim 或任一 part；无 passed review 且无 `userApproved` 时 `PNP_REVIEW_REQUIRED`）、旧 v1 proved claim 可读与改 notes 但重写 `proved` 被拒、`reviewStatus`/`needsReview` 过滤与 `unreviewedProved` 报告的用例；
- PNP LFP：正 Datalog 可达性与成员查询、`examples`/`help`、域/常量/括号/变量/安全规则错误、schema 边界；
- PNP Circuit：XOR 的公式 5 门 vs DAG 4 门、n=8 ANF、n=1–3 公式分布、permanent/determinant、安全整数溢出拒绝、非法真值表/矩阵；
- PNP 注册 smoke（3 工具、无工作区只读动作、资源释放）；
- 工程工具注册 smoke 现在覆盖 5 个工具（含 `weiyang_verify` 的 example/run 与 `weiyang_method` 的 map/brief）；自动环境反馈层、代谢 observe-only 层与免疫层由独立单元测试覆盖；免疫层另注册工具 `weiyang_scar`，代谢行不注册工具。
- 方法习惯静态化（0.15.0）：`weiyang-env-context` 只注册 `weiyang:env`，不再注册 `weiyang:method-habits`，`normalizeConfig` 无 `methodHabits` 键；`METHOD_HABITS_TEXT` 从 `lib/method` 导出，并出现在 `weiyang_method` 的静态工具描述、`map` 的 `view.habits` 与 `【静态方法习惯】` 段；文本含 6 张实践卡 id，含“不是流程约束/可自由取舍/不限制推理路径”，且不出现“必须/禁止/强制调用/tool_choice”；`weiyang:env` 的 `maxChars`/`optionalBudget` 行为不变。

当前结果：工作区 Node v26.15.0 下 `node:test` **167 passed / 0 failed**（`--test-concurrency=4`；0.15.0 全量通过）。三个 registration-smoke 通过（工程 5 工具、太和 1 工具 20 ops、PNP 3 工具）；在 DSH 0.4.0-rc.2 的 Electron Node 下 `bundle-check.mjs` **46 passed / 0 failed / 0 skipped**（补丁为六行，无 agent 预设行；`env-context-no-method-habits` 检查通过）。0.11.0 首轮曾出现 1 次既有跨进程锁测试偶发失败，后续重跑通过、锁实现未改；见下文“未测”。

迁移后的在线只读与计算核对记录见 [examples/live-0.3.0-verification.json](examples/live-0.3.0-verification.json)；该记录是本地自报快照，不替代上表测试，也不构成 P vs NP 结论。

0.4.0 的在线 `weiyang_verify` 核对记录见 [examples/live-0.4.0-verification.json](examples/live-0.4.0-verification.json)：示例计划 `passed`，命令计划默认 `blocked`，显式 `allowCommands:true` 后 `passed`。

0.5.0 的在线 `weiyang_method` 核对记录见 [examples/live-0.5.0-verification.json](examples/live-0.5.0-verification.json)：方法台在桌面 profile 重载后可供当前会话调用，记录 `map`/`explain`/`brief`/`audit` 的返回摘要（20 张卡、7 家族、8 阶段、10 审计字段）。

0.6.0 的在线自动上下文核对记录见 [examples/live-0.6.0-verification.json](examples/live-0.6.0-verification.json)：桌面 profile 重载工程包后，当前 `preset=weiyang` 会话在下一步自动收到“未央环境快照”运行时上下文；记录包含预设、路由、轮次、压力桶、累计用量桶与“非计费”说明。

0.7.0 的在线扩展反馈核对记录见 [examples/live-0.7.0-verification.json](examples/live-0.7.0-verification.json)：桌面 profile 重载工程包后，基础快照自动出现；一次空文件读取失败后自动出现“反馈：本轮 工具失败1(read)”；启动短后台任务后自动出现“态势：jobs=1”，停止过程中出现“jobs=0+1停”。goal/plan/team/subagents 与 workspace 传感器在单元测试中以假服务/事件核对；未在所有真实服务上逐项在线演练。

0.8.0 的在线模型可读格式核对记录见 [examples/live-0.8.0-verification.json](examples/live-0.8.0-verification.json)：桌面 profile 重载工程包（0.8.0）后，基础层改为 `[ENV]` / `turn=` / `ctx=` / `usage=` / `note=` 的 key=value 格式；一次缺失文件读取后自动出现 `fb=cur:toolErr=1(last=read)`。重载会清空 Host 进程内的传感器状态；0.8.0 格式的 `ws=`/`jobs=` 行由单测覆盖，未在本次重载后逐项线上复验（0.7.0 的旧格式 workspace/jobs 已验证）。

0.9.0 的在线编码闸门核对记录见 [examples/live-0.9.0-verification.json](examples/live-0.9.0-verification.json)：重载后 `discover` 识别当前工程包的 Node/npm 与 `test` 脚本；`gate` 运行 `npm run test --silent` 返回 `gate=passed ok=1/1`，通过项不展开输出；一次显式失败命令返回 `gate=failed ... exit=3 ... tail="gate probe failed"`。pytest/Go 发现、未授权拒绝、未知检查与 cwd 越界由单测覆盖；Rust 发现只有代码检查，未线上运行。

0.10.0 的在线免疫疤痕核对记录见 [examples/live-0.10.0-verification.json](examples/live-0.10.0-verification.json)：通过 `plugin_manager set_bundle`（已启用，`changed:false`）触发桌面 profile 的 HMR 重组后，`weiyang_scar` 在当前 `preset=weiyang` 会话可用；同一缺失文件 `read` 两次产生 `FS_NOT_FOUND`，第三次由宿主在 `tools/pre-execute` 拒绝（提示已失败 2 次、暂停约 118s）；`status` 显示 `strikes=2`、`blockedFor=116s` 和疤痕 id；按 id 豁免后 `status` 清空。成功清除、参数变化、控制错误排除、observe、TTL/容量与过滤仍由单测覆盖；未度量误拦率或任务效果。

0.12.0 的在线 observe-only 核对记录见 [examples/live-0.12.0-verification.json](examples/live-0.12.0-verification.json)：工程包重载（`application: "applied"`）后，当前 `preset=weiyang` 会话在下一步收到 `[META] observe-only; … floor=… budget=[…] burn=[…] h=1 zone=…`；首条 `n=0` 且 `missing=errorRate`，工具事件后 `missing` 清除、`n` 随新的累计用量递增。它是本地自报快照，不是独立验证或真实任务效果证据。

0.13.0 的在线 `hw=` 核对记录见 [examples/live-0.13.0-verification.json](examples/live-0.13.0-verification.json)：`plugin_manager set_bundle`（`changed:false`，`application:"applied"`）触发 HMR 后，当前 `preset=weiyang` 会话下一步的 `[ENV]` 第二行由 `turn=17 ctx=10-20% window=1M usage=in59M/out530k` 变为追加 `hw=cpu8t/ram7.8G`；其余行不变。`formatHardware`/`detectHardware`、格式、隐私边界（无 CPU 型号/主机名/负载）与 `hardware:false` 由单测覆盖（`test/env-context.test.mjs` 14 项）。该记录是本地自报，不是独立验证或性能基准。

0.15.0 尚未做桌面 profile 重载后的在线核对（安装/重载由用户决定）；当前证据仅为 `node:test` 167 项、三个 registration-smoke 与 Electron Node 下 `bundle-check.mjs` 46 项。自动 `weiyang:method-habits` 上下文已移除，由“只注册 `weiyang:env`”的单元测试与补丁配置检查覆盖；静态摘要出现在 `weiyang_method` 工具描述与 `map` 输出由单测覆盖。尚未在线核对重载后工具描述是否更新、`map` 是否包含摘要，或模型是否注意/使用静态工具描述。

## 未测

- 未在真实 Windows/macOS 桌面任务上做工程行为对照或成本/延迟测量；
- 全量测试中的既有跨进程锁并发用例在 0.11.0 首轮出现 1 次偶发失败（`only clean busy errors are acceptable`），随后两次重跑通过；未改锁实现，也未消除该时序偶发，资源竞争下仍可能出现。
- `weiyang-metabolism` 已在线出现，但只做 observe-only 注入：`teamLoad`/`taskLoad`/`errorRate` 是可用服务的代理特征，未逐场景校准其解释力；`horizon` 固定为 1，`reserve` 无不确定性区间；未做模型/窗口切换或压缩后的在线效果测量，无跨会话/跨重载持久化（按迭代需要重置），无风险概率头或 actuator。没有真实会话的区间覆盖率、任务质量或成本效果评估；没有外部账单上限（DSH 目前也不提供可靠货币配额）；没有固定配额配置，但这不是成本保证。上下文行本身会增加少量 token 开销。
- `weiyang-immune` 已在桌面 profile 重载后以当前模型的重复缺失文件读取验证最窄链路（两次失败→第三次宿主拒绝→status→forgive），但未度量误拦率、重复失败下降、用户豁免成本或对任务完成质量的影响；未在线验证成功清除、PTC 嵌套调用、远程执行主机或跨进程/重启（成功清除等由单测覆盖）；它按完全相同的参数键生效，同一错误但参数稍有变化不会命中；
- 未验证 `weiyang_check` 的输入事实、来源真实性或模型输出质量；
- 未验证 `weiyang_method` 的历史条目原典准确性、学术争议、关键词匹配的语义召回率或方法建议的实际决策效果；`audit` 只检查结构字段是否写出；6 张实践卡来自本地 22 轮研究/复核记录的自报经验，未做对照效果验证；方法卡是外置按需清单，是否/多大程度影响模型默认行为未测；
- `weiyang-env-context` 在单元测试（假 `systemPrompt`/`tokenMeter`/`sessionProjections`/事件/状态服务）与桌面 profile 在线注入中核对，并在线上触发了 tool-error、jobs 与 workspace 传感器；goal/plan/team/subagents 的在线真实服务尚未逐项演练。未做长会话的频率/体量测量、子代理与多预设在线对照，也未验证新格式对模型后续行为或任务效果的影响；0.15.0 的静态方法习惯摘要位于 `weiyang_method` 工具描述与 `map` 输出（不再自动注入），未在线验证重载后的描述可见性、模型注意/调用频率、token 开销或对研究质量的影响，也不把静态可见当作“已内化为默认知识”；`tokenMeter` 数字的准确性和切换模型时的短暂混合不在本包控制内；工具软失败文本（未标记 `isError`）不会进入反馈计数；
- `weiyang_verify` 的 `reviews` 是自报标签，未做签名/身份/独立性验证；命令只验证退出码和输出断言，不限制命令读写范围；未对所有平台上的进程树超时终止做独立实测；`stdoutSha256` 只固定输出字节，不证明脚本逻辑或数值为真；
- `pnp_lab` 的 `proved` 闸门只约束记账形式（`review.status=passed` 或 `userApproved` 自报标记），不验证复核者独立性、复核质量、证据充分性或结论为真；`parts`/`review`/`scripts` 都是调用者自报数据；
- 未验证与未央演化插件同时安装后的全部运行时交互；只验证了 manifest/patch 行与工具名不重合、工程包不注册预设；
- 未用真实研究长任务评估 PNP 实验台的发现效率、成本或模型使用效果；只验证文档所列有限输入下的计算/存储行为，不验证其足以支持任何 P vs NP 结论；
- 未在 macOS/Linux 实测 PNP 的跨进程锁与路径安全检查；当前结果来自 Windows；
- 未验证个人/危机事项的专业判断。
