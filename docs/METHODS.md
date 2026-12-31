# 工程哲学方法史与方法台

适用范围：`@dsm93721/dsh-weiyang-engineering@0.14.0`。  
性质：**方法史整理 + 可自动化原语**。它是给模型和工程师使用的方法卡，不是对历史原典的校勘，也不是对任何历史人物或流派的真伪判决。

## 1. 这次“重走历史”的落点

本地 `research/` 记录保留了此前两轮升级的摘要：一轮把哲学史整理为 14 站方法史，另一轮把工程史整理为 15 站可靠性/失效学习史；旧 `dsh-taihe` 文档目录已不在当前工作区。同时，`research/HISTORY_LESSONS.md` 记录了前序工程实践反复出现的失败模式，例如把条件命题叫过头、机械套用有限模型、不先读最强基线、审查太晚、未决异议不随交接走、字段增长快于效果证据。

因此本轮不新增“智慧分/哲学等级”，也不把 20 个历史站/传统做成可投票的权威。目标是把历史中**可直接改变判断动作的区分**压缩成方法卡，并接到已有工具。0.14.0 又把本地 22 轮 P/NP 复核中反复出现的失败模式固化为 6 张**实践来源卡**（共 26 张：20 张历史卡 + 6 张实践卡），同样要求“只保留能改变动作的区分”：

1. 先识别当前情境（`select` / `brief`）；
2. 给出短小、可执行、可反驳的语言与下一步（`brief`）；
3. 用结构字段检查自己是否漏写关键项（`audit`）；
4. 需要落案或落闸门时，转到 `weiyang`、`weiyang_taihe` 或 `weiyang_verify`。

## 2. 20 站历史路线

| # | 历史站/传统 | 可迁移的思想价值 | 自动化落点 |
|---|---|---|---|
| 1 | 苏格拉底：定义追问与 elenchus | 把含混名词变成可反驳的工作定义；用边界例/反例修正判准，问不出就保持未决 | `weiyang_taihe clarify`、`weiyang_method audit` |
| 2 | 亚里士多德：四因与三段论 | 不把复杂现象压成单因；区分形式有效与前提真实 | `weiyang_check logic:syllogism`、`method audit` |
| 3 | 怀疑派：等强对立与悬置 | 让证据不足显式成为未决，用重开条件承接 | `weiyang_verify blocked`、`method audit` |
| 4 | 正理派：五支推理 | 把论证展开为宗、因、喻、合、结；理由要有例证，也要找反例 | `weiyang_check inference:check`、`weiyang_verify checks` |
| 5 | 中观：四句与归谬 | 识别假二分；把“有/无/亦有亦无/非有非无”都当候选并查条件 | `weiyang_check logic:check`、`method audit` |
| 6 | 耆那：多面论与条件判断 | 断言从某视角、某条件下成立；保留竞争视角但继续比较证据 | `weiyang_taihe council`、`method brief` |
| 7 | 孔子：正名 | 先校正名称、角色与职责，再谈行动；把责任落到具体角色 | `weiyang_taihe clarify`、`method audit` |
| 8 | 墨家：三表 | 用历史先例、耳目之实、实际应用效果三面检验；找不利后果 | `weiyang_verify evidence`、`weiyang_check cite:check` |
| 9 | 老庄：无为与因势 | 把“不做/少做”当正式方案；警惕过度设计、长期副作用与不可逆干预 | `weiyang decision statusQuo`、`weiyang_taihe design maintenancePlan` |
| 10 | 阿奎那：quaestio | 先列最强异议，再逐条回应并作有限判定；不要把答辩当独立验证 | `weiyang_taihe council/test`、`method audit` |
| 11 | 培根与笛卡尔：四假象、方法怀疑 | 清点个人/群体/语言偏见与隐藏假设；区分观察与解释 | `method audit`、`weiyang campaign assumptions` |
| 12 | 康德与黑格尔：界限、扬弃 | 先问成立条件与适用范围；把反题纳入修正，明确保留与放弃 | `weiyang_verify scope/criteria`、`weiyang_taihe design` |
| 13 | 皮尔士、波普尔、迪昂–奎因、库恩 | 假说—预测—证伪—辅助假设—范式异常；不是只找支持证据 | `weiyang probe.plan`、`weiyang_verify checks` |
| 14 | 罗尔斯、弗里克、维雷杜：社会认识论 | 知识依赖证言、制度与分配；问谁被排除、谁承担认知劳动、概念框架的中心视角；认知不正义与共识制度 | `weiyang_taihe council`、`weiyang decision`、`weiyang_taihe clarify` |
| 15 | 拉卡托斯：研究纲领 | 区分硬核、保护带与问题转换；用进步/退化和停止线评价路线 | `weiyang campaign/cycle`、`weiyang decision` |
| 16 | 西蒙：有限理性与设计科学 | 用约束、满意阈值、可逆小步搜索代替空泛“最优” | `weiyang decision`、`weiyang_taihe act.plan` |
| 17 | 系统论与控制论 | 看边界、反馈、延迟、接口与耦合；局部最优可能整体次优 | `weiyang_verify criteria`、`weiyang_taihe design` |
| 18 | TRIZ 与公理化设计 | 把 trade-off 写成“改善 X 恶化 Y”的具体矛盾，尝试解耦而非只折中 | `weiyang_taihe design`、`method audit` |
| 19 | 工程哲学：Mitcham、Vincenti、Petroski | 工程知识围绕人工物、约束、设计知识、失效与维护生成；成功运营不等于设计知识被理解 | `weiyang_taihe design/incident`、`weiyang_verify criteria` |
| 20 | 安全学习：Reason、Perrow、Vaughan、Safety-II、公正文化 | 报告不是调查，纠正行动不等于验证；看潜伏条件、漂移与正常化偏差 | `weiyang_taihe incident/reflect`、`weiyang_verify evidence` |

这 20 站不是一条“从错误走向真理”的直线：怀疑派与独断论、逻辑形式与经验证据、系统设计与个体责任、创新与维护之间始终有张力。方法卡保留这些张力，不把任何一站变成万能钥匙。

覆盖说明：哲学史的 14 站全部落卡；工程史的 15 站作为来源背景，被抽取为工程哲学、安全学习、系统/设计/失效等可调用卡，没有逐站复刻 15 个工程史条目；拉卡托斯、西蒙、TRIZ、社会认识论等是为今天的设计/审查动作补入的现代化站。

## 2.1 6 张实践来源卡（0.14.0）

这些卡不是历史原典，而是本轮（2026-12，P/NP 研究 22 轮）复核记录中真实出现过的错误类型与检查动作；`era` 与 `source` 字段已如实标明“本地研究实践”。它们回答的是“具体怎么防这类错”，不是“哪位思想家说过”。

| 卡 id | 来自本轮的经验 | 可执行动作 | 工具落点 |
|---|---|---|---|
| `dual-implementation-recompute` | 独立复核脚本抓到位索引/掩码 bug、算术与过滤错误 | 朴素实现 vs 优化实现对拍；小范围全枚举；记录复现命令与期望输出 | `weiyang_verify` command + `stdoutSha256`；`pnp_lab` scripts + `claim_review` |
| `bit-layout-audit` | `rank_swap_plus_kron` 把整行读成单 bit；修复版 mask 写成 `n−1` 而非 `(1<<n)−1` | 写下位序/掩码约定；用 n=1,2 手算逐位展开；与集合实现对照 | `weiyang_check code:check`；`weiyang_verify` checks + evidence |
| `unfiltered-enumeration` | `rc<=3` 过滤漏掉 rank 4，可达集误报 `{1,3}` 实为 `{1,3,4}`；报 min 未报分布 | 先给全集/直方图，再标过滤条件，最后报极值与并列 | `weiyang_verify` checks；`weiyang_check math:stats` |
| `finite-vs-asymptotic` | 有限 w 剖面全低于 `c_rank` 但振荡；有限 w 不是渐近改进证据 | 标 w 范围；渐近主张单列并给出所需极限/递推引理或标为猜想 | `weiyang_verify` scope + checks；`pnp_lab` parts |
| `scope-implication-audit` | 把特定候选 `A′=[x≠y][u≠v]` 的失败写成“0 位切家族被否”；把猜想当已证前提；`min<c_rank` 必要非充分 | 写清对象/量词/条件方向；拆分已证、条件、猜想三栏 | `weiyang_method` audit；`pnp_lab` parts + links |
| `review-correction-loop` | task-17/18 逐项 PASS/FAIL、反例、精确替换文本；复核前 proved 只记 conditional | 逐项 verdict + 反例 + 可替换文本；应用后把 corrections 与 scripts 写入台账 | `pnp_lab claim_review`；`weiyang_verify` reviews + evidence |

这些实践卡的“来源”是本地自报研究记录与复核报告，不是独立验证或同行评议；把某条经验做成卡只是让它可被检索/复用，不代表该经验已被证明普遍有效。

## 3. 从历史到代码的六条原则

1. **只保留能改变动作的区分**。每张卡都有 `operation`、`questions`、`moves`、`guard`、`next`；没有这些的历史介绍不进方法台。
2. **历史来源与设计推断分开**。每张卡保留 `era`、`source`、`station`，但明确说“可迁移价值”是设计性转译；不声称原典作者主张了工程化结论。
3. **方法选择是确定性的、可解释的**。`select` 用关键词与阶段匹配；`methods` 可显式覆盖自动选择；未知 ID 会拒绝，不静默替换。
4. **输出是压缩语言，不是论文**。`brief` 把方法卡压成一句话、方法原语、先问、动作、守卫、下一步和已有工具落点，供模型直接消费。
5. **结构审计只检查写没写**。`audit` 只报告方法卡要求的结构字段是否写出；它不判断内容真实、证据充分、概率校准或审阅者独立。
6. **形式闸门仍交给已有工具**。要落案用 `weiyang_taihe`，要管理长程探究用 `weiyang`，要做确定性计算/检查用 `weiyang_check`，要执行 `need -> check -> evidence -> gate` 用 `weiyang_verify`。

## 4. `weiyang_method` 的五个动作

### `map`

列出 26 张方法卡、7 个家族、8 个阶段和 10 个结构审计字段。先调用它查 ID。

### `explain`

取一张方法卡的历史站、可迁移价值、操作、问题、动作、守卫、下一步和自动化落点。支持短别名，如 `popper`、`rawls`、`simon`、`kant`、`safety`、`triz`。

### `select`

输入 `situation`（建议同时给 `goal`、`stage`、`limit`），返回按关键词与阶段评分排序的方法。给了 `stage` 时优先选择该阶段内命中的方法，再用该阶段默认卡补足，最后才看非阶段关键词；`methods` 存在时按显式列表和顺序返回，**不用关键词改变你的意图**；未知 ID 直接失败。

### `brief`

输入 `situation`，可带 `goal`、`stage`、`limit`、`methods`。返回：

- `headline` / `oneLine`：一句话方法组合；
- `primitives`：方法名、年代、操作、下一步、守卫、已有工具落点；
- `questions` / `moves` / `guards`：可直接读用的问题、动作和反例提醒；
- `auditChecklist`：应写出的结构字段；
- `nextAction` / `nextActions`：最小下一步；
- `automation`：可转用的 `weiyang`/`weiyang_verify`/`weiyang_check`/`weiyang_taihe` 入口；
- `text`：给模型直接阅读的紧凑语言。

### `audit`

输入 `claim`，可带 `scope`、`baseline`、`evidence`、`falsifier`、`alternatives`、`assumptions`、`unknowns`、`stopRule`、`failureModes`、`maintenance`，以及 `methods`。它按选中方法卡的 `auditFields` 取并集，返回：

- `status`：`ready`（所选方法要求的字段都写出）或 `needs-work`；
- `requiredFields` / `presentFields` / `missingFields`；
- `checklist`：逐字段标签、是否已写、追问；
- `questions` / `nextActions`；
- `text`：短审计摘要。

审计的“ready”只表示**结构字段齐全**，不是“主张成立”。要真的执行验证，应把结果转成 `weiyang_verify` 计划或 `weiyang` 探针。

## 5. 与已有工具的分工

| 你需要 | 用什么 |
|---|---|
| 从历史方法中选一个当前可用的思考框架，得到短语言 | `weiyang_method{brief}` |
| 检查自己的主张是否漏写边界、基线、反例、未知项 | `weiyang_method{audit}` |
| 把检查断言、证据哈希、审阅和退出码变成可执行闸门 | `weiyang_verify` |
| 进行多轮探究、预算、假设、探针、预测和交接 | `weiyang` |
| 留下领域案卷、异议、事故、设计、实践路径 | `weiyang_taihe` |
| 计算、逻辑、代码、引用等形式核对 | `weiyang_check` |
| 运行 P/NP 小型有限实验 | `pnp_lfp` / `pnp_circuit` / `pnp_lab` |

## 6. 编程入口

```js
import {
  executeMethod,
  methodMapView,
  METHODS,
  getMethod,
} from '@dsm93721/dsh-weiyang-engineering/method';

const brief = executeMethod({
  op: 'brief',
  situation: '需要审查一个工程方案，找出反例、失效模式和维护责任',
  stage: 'audit',
  limit: 3,
});
```

`executeMethod` 返回 `{ok, op, ...}`；`brief`/`audit` 都返回可 JSON 序列化的结构化对象和紧凑 `text`。方法目录是静态数据，选择器没有模型调用和网络依赖。

## 7. 来源与限制

- 本轮没有重新抓取外部原文：当前环境的外部检索端点在调用时返回 HTTP 500；历史条目依据通识性思想史与本地 `research/ROOT_DIALOGUE.md`、`research/SUBAGENT_FINAL_TEXT.md`、`research/HISTORY_LESSONS.md` 的摘要整理。没有逐页核对原典、译本、页码或学术争议。
- 历史站是“方法卡来源”，不是人物评分。把某站说成“可直接自动化”是设计推断，不是历史事实。
- 关键词/阶段匹配不理解语义：可能误选、漏选或把表面关键词当主题；可用 `methods` 显式覆盖，`select`/`brief` 返回的 `why` 也公开了匹配理由。
- 方法卡和 `audit` 不验证事实、证据真实性、概率正确性、审阅独立性、工程效果或安全。把 `brief` 当“高效语言”不意味着它代替领域专家、实验或真实审查。
- 6 张实践卡的来源是本地研究/复核记录（2026-12），不是外部文献；它们的有效性仍需真实使用检验。完整卡片正文是外置按需清单：0.15.0 起精简“方法习惯”摘要 `METHOD_HABITS_TEXT` 写在 `weiyang_method` 的静态工具描述与 `map` 输出中（非强制，列出 6 张实践卡 id 与按需入口），不再由 `weiyang-env-context` 注册为每会话自动注入的运行时上下文；完整正文仍只有调用 `weiyang_method` 才进入上下文。`dsh-weiyang` 的 persona 与 genome 未改。
