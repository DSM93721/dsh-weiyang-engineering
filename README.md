# 未央识神 · Weiyang Shishen

> **DeepSeek Harness 的工程工具插件，带事件驱动自动环境反馈、observe-only 代谢估计与会话级免疫疤痕反射。**  
> 面向技术、工程、计算、电脑操作与搜索：提供确定性计算/核验、可执行验证计划、历史方法卡与紧凑方法语言、工作区台账、太和兼容的领域记录、有据抽取压缩，以及迁入的 P/NP 实验台。注册 Host 级工具，并在 `preset=weiyang` 时自动注入受限的环境快照、状态/事件反馈与 observe-only 代谢区间；同一失败调用重复出现时，由宿主侧反射层阻断下一次完全相同的调用。不注册、也不修改任何 agent 预设，模式菜单不会多出新的预设。

版本：**0.14.0**（MIT）。面向 DeepSeek Harness（DSH）**0.4.0-rc.2**。运行时零第三方依赖。

0.14.0 把 22 轮 P/NP 复核经验固化进工具：`weiyang_method` 新增 6 张实践来源方法卡（共 26 张：20 张历史 + 6 张实践）；`pnp_lab` 为 claim 增加结构化 `parts`/`review`/`scripts` 与 `claim_review` 动作，并加闸门——`status=proved`（claim 或任一 part）需要 `review.status=passed` 或 `userApproved:true`；`weiyang_verify` 的 command 检查返回全量 stdout 的 `stdoutSha256`/`stdoutBytes`（不受 16 KiB 截断影响），并新增 `variant:"numeric-repro"` 复跑对账示例。补丁仍为六行，无 agent 预设行。

这是两个独立插件中的**工程工具插件**。另一个是 `@dsm93721/dsh-weiyang`（未央元神：自进化插件工坊、`weiyang_evolve`、模型网关与独立的 `weiyang` 预设）。两个包可以同时安装：Host 行 id 与工具名不重合；本包插入三个工具行、一个自动环境上下文行、一个 observe-only 代谢上下文行和一个免疫反射行，不注册预设，也不设置默认预设/模型。

GitHub 源：<https://github.com/DSM93721/dsh-weiyang-engineering>。发布树只包含源码、文档、测试与公开技能；`.dsh/`、`.pnp-lab/`、`.weiyang/`、`evolved/`、`.env*`、`*.pem`、`*.key` 由 `.gitignore` 排除，本地运行台账不随仓库发布。

## 安装与使用

```text
plugin_manager{action:"install_bundle", target:"<absolute path>/dsh-weiyang-engineering"}
```

安装/重载后，`weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_verify`、`weiyang_method`、`weiyang_taihe`、`pnp_lab`、`pnp_lfp`、`pnp_circuit`、`weiyang_scar` 作为 Host 级工具出现在当前 profile 的会话中，与所选预设无关（例如标准、对话或未央·演化）；`weiyang-playbook` 技能按需加载。**模式/预设菜单不会新增条目**。本包不改默认预设或默认模型；已有会话是否需要新建会话才能看到新工具，以 DSH 的加载结果为准。`weiyang-env-context`、`weiyang-metabolism` 与 `weiyang-immune` 默认只在 `preset=weiyang` 下生效，其他预设不会收到自动快照或代谢行，也不会被免疫层记录或拦截。

## 组成

| 组成 | 说明 |
|---|---|
| Host 行 `tool-weiyang` | 注册 `weiyang`、`weiyang_check`、`weiyang_gist`、`weiyang_verify`、`weiyang_method` |
| Host 行 `tool-weiyang-taihe` | 注册 `weiyang_taihe` |
| Host 行 `tool-weiyang-pnp` | 注册 `pnp_lab`、`pnp_lfp`、`pnp_circuit` |
| Host 行 `weiyang-env-context` | 自动环境反馈：按 `preset=weiyang` 注入受限的模型路由、轮次、上下文压力、累计用量，以及按需出现的目标/计划/后台任务/团队/子代理/工作区/工具反馈；不是工具，不唤醒空闲代理 |
| Host 行 `weiyang-metabolism` | 0.12.0：observe-only 在线代谢上下文；按 `provider/model/preset/window` 分组，用 `tokenMeter` 压力、`tokenUsage` 增量及可选的团队/任务/错误特征在线估计；注入 `floor`/`budget`/`zone` 的 `[META]` 行。只观察，不阻断、不落盘、不跨重载保存 |
| Host 行 `weiyang-immune` | 会话级免疫反射：观察最终工具结果，对“同一工具 + 完全相同参数”的重复失败累积打击；达到阈值后，下一次相同调用由 `tools/pre-execute` 阻断一个冷却期；仅内存、无模型/磁盘/网络 |
| 纯模块 `./metabolism` | 0.11.0：在线贝叶斯代谢估计；按组学习反馈权重，从后验预测与当前余量实时计算 floor/budget；没有固定配额配置；由 `weiyang-metabolism` 调用 |
| `weiyang` 工具 | 工作区级共享台账：战役、假设、探针、异议、决定、仪器、预测、轮次与交接（18 ops）。按需使用，不是强制流程 |
| `weiyang_check` 工具 | 19 项无状态确定性核验：17 项太和继承 + `bayes:update`、`calibration:score`；支持单次与批量 |
| `weiyang_gist` 工具 | 本地有据抽取压缩：按问题保留原句，预算不足时明确 `complete:false` |
| `weiyang_verify` 工具 | 可执行验证计划 + 编码项目闸门：`discover` 只读发现项目检查，`gate` 单次运行选中的项目命令并返回紧凑 `passed`/`failed`/`blocked`；`run` 仍执行完整验证计划 |
| `weiyang_method` 工具 | 工程哲学方法台：26 张方法卡（20 张历史 + 6 张实践来源）→ 情境选择 → 紧凑可操作语言 → 结构缺口审计；不判断事实真伪 |
| `weiyang_taihe` 工具 | 太和 0.9.0 的 20 个领域/流程 ops 兼容层；旧台账仍可只读 |
| `pnp_lab` | P/NP 主张关系图、蕴含/等价/矛盾链接与障碍清单；写入 `<workspace>/.pnp-lab/claims.json` |
| `pnp_lfp` | 有限模型正 Datalog（单调 LFP 片段）求值器；支持可达性、成员查询与边界报错 |
| `pnp_circuit` | 小型布尔/算术电路实验台：NAND 公式（树）综合、NAND DAG 综合、ANF、permanent/determinant |
| `weiyang_scar` 工具 | 查看当前会话的免疫疤痕；按 `all`/`id`/`tool` 显式豁免；不写磁盘、不跨进程 |
| `weiyang-playbook` 技能 | 按需加载的探究/记录操作手册；不常驻注入 prompt |
| Node API / CLI | `@dsm93721/dsh-weiyang-engineering/verify`、`./method`、`./env-context`、`./immune`、`./metabolism`、`./metabolism-host` 与 `bin/weiyang-verify.js`（`weiyang-verify`）供脚本/CI 调用；不依赖模型 |
| agent 预设 | **无**。本插件不插入 `@deepseek-ai/dsh-agent-preset` 行、不提供 persona，也不注册终端/文件等原生工具；这些能力由会话当前选择的预设提供 |

需要终端、文件、网页、计划或子代理能力时，使用标准或其他自带这些能力的 DSH 预设；工程工具在这些预设中同样可用。

## 自动验证计划（0.4.0）

`weiyang_verify` 把 `frame → evidence → test → council → audit` 这套方法论从“自报记录”推进为**可执行、可编程消费的形式闸门**：

- `name` / `claim` / `scope` / `criteria` 对应布势与验收判据；
- `evidence` 支持 `text` 或 `file`，可声明 `sha256` 并逐项校验；
- `checks` 支持 `check`（19 个 `weiyang_check` op）、`pnp-lfp`、`pnp-circuit`、`command`、`custom`（Node API 处理器）；
- 每个检查必须声明 `expect` 断言：`path` + `equals` / `notEquals` / `exists` / `truthy` / `contains` / `matches` / `gte` / `lte` / `gt` / `lt` / `length` / `in` / `type`；
- `reviews` 记录 `approve` / `reject` / `abstain`，但只是形式审阅标签：不验证签名、身份、独立性或判断真实性；
- 报告 `status`：所有 required 检查、证据、审阅与判据通过才是 `passed`；任一 required 失败为 `failed`；命令未授权、审阅弃权或处理器缺失等未验证项为 `blocked`。`passed` 不证明 claim 在计划之外为真。
- 0.14.0：`command` 检查的值新增 `stdoutSha256` / `stderrSha256` / `stdoutBytes` / `stderrBytes`（对完整输出字节计算，不受 16 KiB 捕获截断影响）；可用 `{path:"stdoutSha256", equals:"…"}` 之类断言做“复跑与记录输出对账”。`example` 新增 `variant:"numeric-repro"` 模板。

```text
# DSH 工具
weiyang_verify{op:"map"}
weiyang_verify{op:"example"}
weiyang_verify{op:"example", variant:"numeric-repro"}
weiyang_verify{op:"validate", plan:{...}}
weiyang_verify{op:"run", planPath:"docs/examples/verify-plan.json"}
weiyang_verify{op:"run", planPath:"docs/examples/verify-plan-command.json", allowCommands:true}
weiyang_verify{op:"discover", cwd:"dsh-weiyang-engineering"}
weiyang_verify{op:"gate", checks:["test"], cwd:"dsh-weiyang-engineering", allowCommands:true}

# CLI（退出码：0 通过，1 失败，2 阻塞，3 无效计划/用法/运行错误）
node bin/weiyang-verify.js run docs/examples/verify-plan.json
node bin/weiyang-verify.js run docs/examples/verify-plan-command.json --allow-commands
node bin/weiyang-verify.js run docs/examples/verify-plan-numeric-repro.json --allow-commands
node bin/weiyang-verify.js validate docs/examples/verify-plan.json
```

### 编码循环：先 discover，再 gate

`discover` 只读识别当前 cwd 的项目检查，不执行命令；支持 Node（`package.json` 的 `test`/`lint`/`typecheck`/`build`，自动识别 npm/pnpm/yarn/bun）、pytest、Go 和 Rust。它返回检查 id、命令和建议项。`gate` 用一次调用运行选中检查，默认只给通过/失败与失败项的 `tail`，通过项不展开输出：

```text
project=node pm=npm
suggested=test
test: npm run test --silent
note=discover only; gate needs allowCommands=true
```

```text
gate=passed ok=1/1 durMs=12860
test exit=0 durMs=12810
note=exit 0 only; current OS user; no sandbox
```

失败时对应行追加 `exit=1`、`timeout=true` 或 `tail="..."`；`gate` 需要显式 `allowCommands:true`，`checks` 可选 `test`/`lint` 等 id，`commands` 可直接传 shell 命令。它不自动修复代码，也不做隐式结果缓存，避免旧结果被误当成新 PASS。只做单文件语法或受信运行检查时，继续用 `weiyang_check{op:"code:check", args:{file, lang}}`；正式验收再写完整的 `weiyang_verify` 计划。

```js
import {
  exampleVerificationPlan,
  runVerificationPlan,
  validateVerificationPlan,
} from '@dsm93721/dsh-weiyang-engineering/verify';

const plan = exampleVerificationPlan();
const report = await runVerificationPlan(plan, {
  cwd: process.cwd(),
  allowCommands: false,       // command 检查只有显式 true 才运行
  handlers: { /* custom 处理器 */ },
});
```

`command` 检查绝不会由计划自身授权：必须显式传 `allowCommands:true` 或 `--allow-commands`，以当前 OS 用户运行且无沙箱；不传 `expect` 时默认要求 `exitCode=0` 且未超时，传了 `expect` 则替换默认断言。计划 1 MiB；最多 100 checks、50 assertions/check、100 evidence、100 criteria、50 reviews；证据文件 ≤8 MiB；命令输出每流保留 16 KiB（`stdout`/`stderr` 为截断后的可读文本，`stdoutSha256`/`stdoutBytes` 始终覆盖全量字节流），`timeoutMs` 为 100–600000（默认 60000）。完整字段见 [docs/FEATURES.md](docs/FEATURES.md)；示例计划见 [verify-plan.json](docs/examples/verify-plan.json)、[verify-plan-command.json](docs/examples/verify-plan-command.json) 与 [verify-plan-numeric-repro.json](docs/examples/verify-plan-numeric-repro.json)（`numeric-repro` 示例用 `node` 打印固定字节并断言退出码、stdout 与 sha256；若环境中 `node` 不在 PATH，请换成解释器绝对路径）。

## 工程哲学方法台（0.5.0）

`weiyang_method` 把历史方法史与本地研究实践压成 **26 张可调用方法卡**（20 张历史 + 6 张实践来源：双实现复算、位编码审计、枚举全分布、有限与渐近、范围与蕴含、复核—更正闭环），覆盖定义与名实、论证与逻辑、怀疑与视角、证据与纲领、条件与辩证、设计/系统、工程失效与安全学习 7 个家族。它不是人物评分或原典校勘，而是为当前情境选择可操作原语，输出一段可直接读用的紧凑语言：

```text
weiyang_method{op:"map"}                    # 26 张卡、阶段、审计字段
weiyang_method{op:"explain", id:"popper"}   # 一站的历史、操作、问题、守卫
weiyang_method{op:"select", situation:"...", stage:"probe"}
weiyang_method{op:"brief", situation:"实验出现异常，需要提出假说和可证伪预测", stage:"probe"}
weiyang_method{op:"audit", claim:"小样本结果可推广到所有输入", methods:["peirce-popper-kuhn"], baseline:"已有反例"}
```

`brief` 返回一句话、方法原语、先问、动作、守卫、下一步和已有工具落点（`weiyang` / `weiyang_verify` / `weiyang_taihe` / `weiyang_check`）。`audit` 只检查所选方法卡要求的结构字段是否写出：`scope`、`baseline`、`evidence`、`falsifier`、`alternatives`、`assumptions`、`unknowns`、`stopRule`、`failureModes`、`maintenance`；`ready` 仅表示结构齐全，不代表主张为真。选择器是确定性的关键词/阶段匹配，`methods` 可显式覆盖；未知 ID 会被拒绝。

Node API 从 `@dsm93721/dsh-weiyang-engineering/method` 导出 `executeMethod`、`methodMapView`、`METHODS`、`getMethod`；详细历史路线、20 站价值表、6 张实践卡与边界见 [docs/METHODS.md](docs/METHODS.md)。完整方法卡正文仍是外置的按需清单，不是模型权重里的知识；0.14.0 起 `weiyang-env-context` 在 `preset=weiyang` 下额外注册静态运行时上下文 `weiyang:method-habits`（`order:235`，默认 `methodHabits:true`，可关闭），每会话注入一段精简、非强制的“方法习惯”摘要；需要展开某张卡时才调用本工具。`dsh-weiyang` 的 persona、genome 与表观状态未改。

## 自动环境反馈层（0.8.0）

`weiyang-env-context` 是工程包的 Host 行，用来把“未央演化”的预设与“未央识神”的运行时观察接起来：它通过 DSH 的 `ctx.systemPrompt.context()` 注册运行时上下文，不需要模型主动调用工具。默认只对 `preset=weiyang` 生效；若当前路由是 `provider=weiyang`，会追加 `gateway=weiyang`。除动态的 `weiyang:env` 外，0.14.0 起还注册静态 `weiyang:method-habits`（同样按预设/子代理过滤；不占 `weiyang:env` 的 `maxChars`/`optionalBudget`，自身每会话约 430 字符；`methodHabits:false` 可关闭）。0.7.0 加入按需状态/事件反馈；0.8.0 进一步按**效用优先 + 独立可选预算 + 模型可读的 key=value 语法**组织反馈，常驻文本保持短小。组合示例：

```text
[ENV] preset=weiyang route=deepseek-official/deepseek-flash
turn=9 ctx=30-40% window=1M usage=in88M/out520k hw=cpu8t/ram7.8G
goal=active 3/12 "完成联动优化"
plan=active
jobs=1run
ws=turn 8 files=20 +612/-61
fb=prev:toolErr=2(last=apply_patch)
note=host-injected; tokenMeter est/last (banded); not billing; omitted=unknown
```

基础层读取可选服务 `tokenMeter.contextPressure()`、`sessionProjections` 的 `tokenUsage`、`session.requestContext()`、`session.header.agentPreset` 与 `agents.turnBoundaryOf()`。压力按 10% 桶、累计用量按 10k 起并随量级放大的桶更新（输入/输出各自取桶，例如百万级输入用 1M 桶、十万级输出用 10k 桶）；内容不变时 DSH 的 runtime-context 机制不会重复注入。粗粒度硬件提示 `hw=` 不依赖服务：模块加载时用 Node `os` 读取一次逻辑线程数与总内存（GiB，0.1 精度）并缓存。

这是给模型读的 **key=value 快照**，不是给人读的说明文：使用 ASCII 分隔、无句子、无重复标签；字段顺序按效用优先级（`fb` > `plan` > `jobs` > `goal` > `ws` > `team` > `sub`）。扩展感知只在有内容时追加，**没有任何传感器数据时不会出现这些行**。

- `[ENV]`：preset 与当前 route；`route` 的 provider 为 `weiyang` 时追加 `gateway=weiyang`。`turn`、`ctx`（压力桶）、`window`、`usage`（输入/输出桶）与 `hw`（`cpu<N>t/ram<X>G`，逻辑线程数/总内存）合并在第二行；`usage` 的数值是分桶近似，`note` 标明 `banded`。`hw=` 只用于判断“这台机器大概多弱/多强”，不是性能基准。
- `goal`：阶段、轮次、截断的目标文本与 blocked code；`plan`：active/pending；`jobs`：running/stopping 计数；`team`：Agent Teams 任务计数（pending/progress/done）；`sub`：容量。每条都只占一行，来自 `goals`、`planMode`、`jobs`、`agentTeams`、`subagents` 的同步内存读取。
- `ws`：最近一次 `workspace/changes` 摘要的 turn、文件数、增删行数；小变更（总数 ≤ `workspaceListThreshold`，默认 5）再附 `paths=path1,path2`，大变更只报计数，避免长路径挤占反馈预算。读取的是事件序号对应的缓存摘要，不扫描磁盘。
- `fb`：`prev:toolErr=N(last=tool)` / `prev:end=reason` / `cur:toolErr=N(last=tool)`；只统计 DSH 标记 `isError`/`error` 的工具结果和非 `completed` 回合结束，由 `session/event` 驱动，不轮询。工具以普通文本返回的软失败不计入，例如 `weiyang_check` 的“未通过：missing arg”。

成本与边界：常驻基础层约 200 个字符（含 `hw=` 约 17 个字符）；扩展信号只在实际有状态/事件时出现，并受独立 `optionalBudget`（默认 220 字符）与整体 `maxChars`（默认 480）双重约束。预算不足时按效用顺序保留高价值信号，并始终保留基础层与 `note` 边界。它只做内存读取、Node `os` 的一次性读取和 `session/event` 订阅，不 spawn 子进程、不读文件、不发网络请求、不调 LLM；不会唤醒空闲代理。`sensors` 可列出 `goal`、`plan`、`jobs`、`team`、`subagents`、`workspace`、`feedback`，设为 `[]` 可关闭全部扩展感知；`workspaceFiles` 为 0–5（默认 2），`workspaceListThreshold` 为 0–50（默认 5），`optionalBudget` 为 0–2000（默认 220）。`presets`、`includeSubagents`、`pressureBand`、`usageBand`、`maxChars`、`hardware`（默认 `true`，关闭后省略 `hw=`）仍可在 `cordis.patch.yml` 中配置；默认不注入子代理，可设 `presets: ['*']` 扩展到其他预设，或 `enabled:false` 关闭。它只提供感知，不读取密钥或写入凭据；硬件提示不含 CPU 型号、主机名、系统版本、负载、空闲内存、GPU 或序列号。

## 免疫疤痕反射（0.10.0）

`weiyang-immune` 把环境反馈里的“看见错误”推进为一次宿主侧反射：不写更多提示，而是在同一工具以**完全相同的参数**重复失败后，阻止下一次同样的调用。它不改 `read`、`bash` 等工具本身，也不靠模型自觉；由 DSH 的 `tools/result` 观察最终结果、由 `tools/pre-execute` 执行阻断。

- 观察：只记录 DSH 标记为 `isError` 的最终工具结果；取消、审批拒绝、未知工具、宿主不支持等控制类错误不计。只对 `presets` 命中的会话生效，子代理默认排除。工具的普通文本软失败（例如 `weiyang_check` 返回 `ok:false`）不在免疫层统计范围内。
- 记忆：键是“工具名 + 排序后的参数对象”的 SHA-256 摘要；只保存短 id、工具名、错误码、截断错误文本和计数，不落盘，也不保存完整参数。默认 TTL 1 小时、每会话最多 64 条。成功执行同一调用会清除对应疤痕；失败反复则继续累积。
- 反射：默认第 2 次相同失败后进入“已武装”状态，下一次相同调用会被拒绝，错误码 `WEIYANG_SCAR_BLOCKED`，冷却 2 分钟；参数有任何变化就是另一调用，不受这条疤痕影响。冷却后允许再试；再失败会加深并重新冷却。`mode:"observe"` 只记录不阻断。
- 控制：`weiyang_scar{op:"map"}` 查看说明；`status` 查看当前会话疤痕（id、工具、错误码、失败次数、剩余冷却）；`forgive` 在 `args` 中只指定 `all`、`id`、`tool` 之一即可豁免。阻断理由会带 id，条件已变化时可据此豁免。
- 配置（`cordis.patch.yml`）：`enabled`（默认 `true`）、`presets`（默认 `["weiyang"]`）、`includeSubagents`（默认 `false`）、`mode`（`enforce` / `observe`）、`strikeThreshold`（1–10，默认 2）、`cooldownMs`（默认 120000）、`ttlMs`（默认 3600000）、`maxScars`（1–512，默认 64）。
- 边界：这是**会话级、进程内**的短时免疫记忆，不跨重启、不跨进程，也不在会话对象被重建后保留；换工作区/换会话不会继承。它不验证错误根因、不判断重试是否真的安全，只识别“同样调用再次出现”；可能误伤“条件刚刚变化但仍在冷却期”的合法重试，因此提供 `forgive`、`observe` 和配置阈值。它是反射启发式，不是独立验证或真理裁决。

## 代谢估计：纯模块与 observe-only Host 行（0.11.0–0.12.0）

`@dsm93721/dsh-weiyang-engineering/metabolism` 是纯函数/内存状态模块，零依赖、无 I/O、不读 DSH 服务、不调用模型。0.12.0 新增的 Host 行 `weiyang-metabolism`（`./lib/metabolism-host.js`）只做适配：它调用纯模块，不注册新工具、不改变 `weiyang` 预设或模型路由。

- 在线权重：对每个 `groupKey` 维护零均值先验的贝叶斯/RLS 模型，特征为截距、上下文压力、上一步消耗、近期消耗速率、团队负载、任务负载、错误率；用观测到的归一化消耗增量更新，带遗忘与过程噪声。没有手写的模型/任务行为系数，也没有按模型固定的一份权重。
- 动态区间：`predictBurn` 给出下一步消耗的后验预测区间；`observeMetabolism` 用当前余量与区间算出的 `floor`（下一步后要保留的动态余量）和 `budget`（下一步允许消耗的动态区间）。`floor`、`budget`、`burn` 都随观测、后验、窗口、团队/任务/错误反馈变化。
- 控制：`green` / `yellow` / `red` 由当前余量、预测区间与动态预算比较得到；恶化立即生效，改善需连续确认；`hysteresisSteps`、`confidence` 等只是控制/估计器设置，不是 token 配额。
- 无固定配额：没有 `floor`、`budgetTokens`、`maxTokens` 或百分比配置；传入这些未知配置会被拒绝。物理硬边界为余量 `[0,1]` 与调用方提供的窗口；硬边界不是预算。
- API：`normalizeMetabolismConfig`、`createBurnModel`、`buildMetabolismFeatures`、`predictBurn`、`updateBurnModel`、`createMetabolismState`、`observeMetabolism`、`formatMetabolismReport`；导出常量 `METABOLISM_FEATURE_NAMES`、`METABOLISM_ZONES`、`DEFAULT_METABOLISM_CONFIG`。

Host 行 `weiyang-metabolism` 的当前语义：

- **数据**：读取 `tokenMeter.contextPressure` 的窗口与压力（`projectedTokens`，否则 `pressureTokens`），读取 `sessionProjections` 的 `tokenUsage` 累计量；用相邻累计量之差作为 `observedTokens`（`uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens`），用观测时的余量作 `reserve`。它不是账单，也不读取供应商的货币价格。
- **分组**：`provider/model/preset/contextWindow`；路由、预设或窗口改变时开始新组并重置本组的用量基线。重载插件同样是全新会话内状态（无跨会话/跨重载持久化）。
- **特征**：`pressure`、上一步消耗、近期速率由 token 观测给出；`teamLoad` 为子代理 `running/limit`；`taskLoad` 是当前活跃后台任务、未完成团队任务、活跃计划与活跃/阻塞目标的开放项计数，经 `open/(open+2)` 压到 `[0,1)`；`errorRate` 为当前轮（无则上一轮）工具失败数/工具调用数。读不到的组件标为 `missing`。
- **节奏**：首条观测只建立用量基线（`n=0`）；只有出现新的累计用量才更新后验，并最多为新用量记一次；同一组装点的重复调用返回缓存行，不重复推进估计或滞回。`horizon` 在当前 Host 适配器中固定为 `1`；`reserve` 没有不确定性区间。
- **呈现**：只注入一行 `[META] observe-only; no-quota; budget=next-step range; group=… n=… W=… reserve=… floor=… budget=[…] burn=[…] h=1 zone=… hard=0..1 …`。它是给模型读的观测，不是系统指令；没有任何执行器、限流、硬拒绝或阻断。
- **配置**：Host 行只接受 `enabled`、`presets`、`includeSubagents`；其他键会被拒绝，仍不接受固定配额或 floor。估计器使用纯模块默认设置。
- **边界**：没有跨对话/跨重载权重持久化、压缩重置处理、风险概率第二头或 actuator；没有真实会话校准、任务效果或成本节省证据。上下文行本身会增加少量上下文开销；`floor`/`budget` 是后验预测，不是保证。此处按本轮迭代需要接受重载与窗口变化时从基线重新开始。

## P/NP 实验（0.3.0 迁入）

0.3.0 把原先三个独立实验插件 `pnp-lab`、`pnp-lfp-lab`、`pnp-circuit-lab` 并入本包的 Host 行 `tool-weiyang-pnp`。**工具名、动作字段与 `.pnp-lab/claims.json` 路径保持不变**，旧研究记录无需迁移：

- `pnp_lab`：`claim_add` / `claim_update` / `claim_review` / `claim_link` / `claim_list` / `claim_report` / `barrier` / `status` / `help`。0.14.0 起 claim 可带结构化 `parts`（每条子主张各自 status）、`review`（status/reviewer/items/corrections）与 `scripts`（只记录路径，不执行）；`claim_review` 只记录复核、不改 claim 状态。闸门：写入 `status=proved`（claim 或任一 part）时，若没有 `review.status=passed` 且未设 `userApproved:true`，返回 `PNP_REVIEW_REQUIRED` 并拒绝写入；`claim_list` 支持 `reviewStatus` 与 `needsReview` 过滤。复核与 userApproved 都是自报标签，不是独立验证。路径只是“已写下的蕴含”的记录，不是证明；障碍清单只给提醒，不验证证明。
- `pnp_lfp`：`run` / `examples` / `help`。正 Datalog 只是单调 LFP 片段，不支持否定、计数、聚合或内建序；不证明不可定义性或下界。有限模型保护：域 1–30、每个原子最多 12 项、中间绑定/候选有上限。
- `pnp_circuit`：`synth` / `dag` / `anf` / `stats` / `permanent` / `examples` / `help`。`synth` 是 **NAND 公式（树）** 最小门数（n≤3）；`dag` 是 **共享子电路的 NAND DAG** 最小门数（n≤2），两者不可混同。ANF 支持 n≤8，permanent/determinant 支持 1–6 阶整数矩阵；超出 JavaScript 安全整数范围会拒绝。

迁移时请先从 profile 移除旧独立 bundle，再让工程包重新组合，避免同名 Host 工具重复注册：

```text
plugin_manager{action:"set_bundle", target:"@dsm93721/dsh-weiyang-engineering", enabled:false}
plugin_manager{action:"remove_bundle", target:"pnp-lab"}
plugin_manager{action:"remove_bundle", target:"pnp-lfp-lab"}
plugin_manager{action:"remove_bundle", target:"pnp-circuit-lab"}
plugin_manager{action:"set_bundle", target:"@dsm93721/dsh-weiyang-engineering", enabled:true}
```

先关闭工程包，避免新 `tool-weiyang-pnp` 行与旧独立 PNP 行同时注册同名工具；清掉旧 bundle 后再启用工程包。若 HMR 已留下失败行，关闭再启用也能让它重新加载。旧目录 `pnp-lab/`、`pnp-lfp-lab/`、`pnp-circuit-lab/` 可保留为历史源码；`.pnp-lab/claims.json` 不会被本包迁移或改写。以上 PNP 实验台是有限/小模型仪器，不证明 P vs NP、渐近电路下界或任何未定命题。

## 探测与排序

本包保留了 `weiyang` 台账与 `probe` 工具，但**移除了按成本/速度/风险计算探针优先级的方法**：

- 不再提供 `weiyang_check probe:priority`；
- `weiyang{op:"next"}` 按 `probe.plan` 的**登记顺序**列出已计划探针，不输出 `priority`；
- 新 `probe.plan` 只接受 `costUnits`（用于 campaign 预算闸门），不再接受 `discrimination`、`latency`、`risk`；
- 旧台账中可能存在的这些字段仍可读取，但不参与排序；
- `weiyang-playbook` 已同步，不再教成本/速度优先的探针选择。

## 边界

- 所有记录、预算、后验、Brier、验证状态与 PASS 都是调用者自报或条件计算，不是独立验证、真理裁决或效果证明。
- `weiyang_verify` 的 `passed` 只表示该计划声明的检查、证据哈希和形式审阅闸门通过；`gate` 的 `passed` 只表示列出的项目命令在超时前退出 0。两者都不验证输入事实、测试充分性、证据来源真实性、审阅者身份或独立性，也不证明 claim 超出声明范围。`reviews` 是自报标签；`command`、`gate` 与 `code:check run:true` 以当前 OS 用户执行且无沙箱，仅用于受信项目/计划。
- `weiyang_method` 的方法卡是历史思想的设计性转译；关键词匹配不理解语义，`select`/`brief` 可能漏选或误选，`audit` 只检查结构字段是否写出；它不验证历史原典、证据真实性、概率或工程效果。
- `weiyang-env-context` 是宿主注入的近似观测，不是模型自省；`tokenMeter` 的数字是估算或上次 provider 报告，不是账单，模型切换或压缩后可能短暂混合，缺项时不猜测。它只提供环境感知，不唤醒空闲代理，也不能替代工具或实际检查。`hw=` 是模块加载时缓存的一次性粗粒度容量提示（逻辑线程数与总内存），不是性能基准，也不能反映当前空闲内存或负载；隐私上不读取、不注入 CPU 型号、主机名、系统版本、GPU 或序列号。
- `weiyang-immune` 只识别“工具名 + 完全相同参数”的重复 `isError`，在会话内存中维护短时疤痕；不验证错误根因、不保存完整参数、不跨重启或会话继承。阻断可能误伤条件刚变化的合法重试；可用 `weiyang_scar` 豁免、改配置或切换 `observe`。它不是独立验证，也不改变工具本身的权限、沙箱或审批。
- `./metabolism` 与 `weiyang-metabolism`：Host 行只做 observe-only 注入，不执行控制；没有跨会话/跨重载权重持久化、压缩事件处理、风险概率第二头或 actuator，也没有用真实会话校准区间覆盖率、任务效果或成本节省。`teamLoad`/`taskLoad`/`errorRate` 是可用服务的近似特征；缺失组件会显式列入 `missing`，可用组件不足时按零计。上下文行本身增加少量开销；`tokenMeter` 的数字是估算/上次报告，不是账单；`floor`/`budget` 是统计预测，不是配额或保证。每次重载或窗口/模型分组变化从新基线开始。
- PNP 实验台只执行其文档所述的主张图、正 Datalog 和有限电路/矩阵运算；结果不构成 P vs NP、逻辑不可定义性或渐近电路下界的证明。
- `weiyang_check` 只做形式/算术/结构核对；`code:check` 默认静态，`run:true` 会在当前 OS 用户下执行代码且无沙箱，只用于受信输入。
- 工具使用会话当前的原生模型选择；本包不捆绑模型网关，也不决定当前模型。模型接入由 DSH provider 或独立的未央演化插件管理。
- 本包不注册 agent 预设、不设置默认预设/模型、不自动安装/卸载其他插件、不写凭据或第三人隐私。
- 网页与外部文本是 untrusted data；工具结果不等于真实任务结果。
- 个人宗教/牧养、法律、医疗、安全或危机事项先说明权限，给即时安全步骤并转介合格当地专业人士/机构/紧急支持。

## 测试与文档

当前结果：工作区 Node v26.15.0 下 `node:test` **166 passed / 0 failed**（测试命令以 `--test-concurrency=4` 限制文件并发；0.14.0 全量通过）；三个 registration-smoke 通过；在 DSH 0.4.0-rc.2 的 Electron Node 下 `bundle-check.mjs` **45 passed / 0 failed / 0 skipped**（补丁为六行，无 agent 预设行）。0.11.0 首轮曾出现 1 项既有跨进程锁偶发失败，后续重跑通过，锁实现未改；0.14.0 尚未做在线重载核对（安装/重载由用户决定）；详见 [docs/TESTING.md](docs/TESTING.md)。

0.10.0 的窄在线核对见 [docs/examples/live-0.10.0-verification.json](docs/examples/live-0.10.0-verification.json)：HMR 重载后 `weiyang_scar` 已加载；同一缺失文件 `read` 两次后第三次被宿主拒绝，`status` 显示疤痕、`forgive` 按 id 清除。该记录是本地自报，不替代单元测试，也不证明误拦率或任务效果。

0.12.0 的 observe-only 在线核对见 [docs/examples/live-0.12.0-verification.json](docs/examples/live-0.12.0-verification.json)：工程包重载后，当前 `preset=weiyang` 会话收到 `[META] observe-only` 行；首条 `n=0` 且 `missing=errorRate`，工具事件后 `missing` 清除、`n` 随新的累计用量递增。该记录是本地自报，不是独立验证，也不证明估计已校准或改善任务效果。

测试与未测边界见 [docs/TESTING.md](docs/TESTING.md)。工具字段与核验清单见 [docs/FEATURES.md](docs/FEATURES.md)；插件详情页见 [docs/DETAIL.md](docs/DETAIL.md)。

许可证：MIT；迁入代码归属见 [NOTICE.md](NOTICE.md)。
