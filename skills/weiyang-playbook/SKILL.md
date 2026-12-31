---
name: weiyang-playbook
description: 未央循环的按需操作手册：布势、探针选择、区间信念更新、对辩、取舍、预算/停止线、自造仪器、预测校准、交接，以及自动环境上下文、会话级免疫疤痕反射、历史工程哲学方法台、可执行验证计划、迁入的 20 个领域/流程 ops、19 项确定性核验、有据 gist 和 P/NP 实验台。用于开放问题研究、工程方案比较、长任务和需要跨会话延续的探究；简单问答无需加载。
---

# 未央操作手册

这套手册只展开“怎么做”，不重复 `weiyang` 工具字段；字段以 `weiyang{op:"map"}` 返回为准。所有记录、预算、后验与 Brier 都是自报或条件计算，不是独立验证。

## 0. 工具与太和兼容层

- `weiyang`：未央探究内核，18 个 ops；先 `weiyang{op:"map"}`。
- `weiyang_taihe`：原太和 0.9.0 的 20 个领域/流程 ops（`frame`、`evidence`、`test`、`council`、`clarify`、`incident`、`archive`、`design`、`reflect`、`act.plan`、`act.review`、`path.*`）；先 `weiyang_taihe{op:"map"}`。字段、闸门与自报边界沿用太和原语义。
- `weiyang_check`：19 项确定性核验。太和继承的 `math:*`、`logic:*`、`cipher:substitution`、`cite:check`、`code:check`、`claim:gate`、`risk:audit`、`team:plan`、`inference:check`、`change:*` 与未央 `bayes:update`、`calibration:score` 共用单/批量接口；不要用它证明输入或结论真实。
- `weiyang_verify`：把布势/证据/测试/审阅/复核落成可执行验证计划；`map`/`example` 查字段与示例（`variant:"numeric-repro"` 为复跑对账模板），`validate` 先校验，`run` 执行。计划字段为 `name/claim/scope/criteria/evidence/checks/reviews`，检查种类为 `check/pnp-lfp/pnp-circuit/command/custom`，每项显式 `expect` 断言；报告为 `passed/failed/blocked`。`command` 只有显式 `allowCommands:true` 才运行，无沙箱；其结果含全量 `stdoutSha256`/`stdoutBytes`（不受 16 KiB 截断影响），可用 `expect` 断言；审阅只是自报标签，`passed` 只覆盖计划声明的形式闸门。
- `weiyang_method`：方法台；`map` 查 26 张方法卡（20 张历史 + 6 张实践来源）/阶段/审计字段/静态“方法习惯”摘要，`explain` 看一站，`select`/`brief` 由 situation/stage 选方法并生成紧凑语言，`audit` 只检查结构字段是否写出。方法卡是设计性转译，不是原典校勘或真理裁决；`methods` 可显式覆盖关键词择选，未知 ID 会被拒绝。完整卡片正文是外置按需清单；0.15.0 起精简“方法习惯”摘要 `METHOD_HABITS_TEXT` 在 `weiyang_method` 的静态工具描述与 `map` 输出中（非强制；列出 6 张实践卡 id），不再由 `weiyang-env-context` 自动注入；卡片正文仍需调用本工具才进入上下文。`dsh-weiyang` 的 persona/genome 未改。
- 自动环境反馈层（不是工具，无需调用）：仅在 `preset=weiyang` 下，宿主会在每步自动注入一段面向模型的 `key=value` 快照：`[ENV]`/`turn`/`ctx`/`window`/`usage`/`hw` 基础层（`hw=cpu<N>t/ram<X>G` 是模块加载时缓存的粗粒度线程数/总内存提示，不是性能基准）；有数据时按效用优先级附 `fb`（本轮/上轮工具失败与异常结束）、`plan`、`jobs`、`goal`、`ws`（大变更只报计数）、`team`、`sub`，受独立可选预算和总长度约束。`note` 说明它是宿主注入的近似观测，不是模型自省或账单；不读取隐藏思维链；缺项不猜测；默认不覆盖子代理。若快照缺席，不要在回答里假装看到了数字；需要精确值或实际验证时仍用工具/检查。
- 免疫疤痕反射（0.10.0，不是工具，宿主侧）：`weiyang-immune` 只在 `preset=weiyang` 的会话内记录 DSH `isError` 的工具结果。同一工具以完全相同参数失败达到阈值后，下一次相同调用会被宿主拒绝（`WEIYANG_SCAR_BLOCKED`）；参数变化不命中，成功会清除。疤痕只在内存、默认 1 小时 TTL，不跨重启。需要查看或豁免时用 `weiyang_scar{op:"status"}` / `forgive`（`args` 只给 `all`/`id`/`tool` 之一）；不要把它当错误根因验证，也不要原样重试同一失败调用。
- 编码循环（0.9.0）：`weiyang_verify{op:"discover", cwd}` 只读识别项目检查；`weiyang_verify{op:"gate", checks:["test"], cwd, allowCommands:true}` 单次运行并返回紧凑 PASS/FAIL 与失败 tail（通过项无输出）。`gate` 需要显式 `allowCommands:true`，PASS 只表示所列命令在超时前退出 0；不证明代码正确或测试充分。快速语法检查用 `weiyang_check{op:"code:check"}`；正式验收再写完整 `weiyang_verify` 计划。
- `weiyang_gist`：本地有据抽取压缩；预算不足返回 `complete:false`，不是生成式摘要。
- `pnp_lab` / `pnp_lfp` / `pnp_circuit`：0.3.0 迁入的 P/NP 有限实验台。`pnp_lab` 记录主张、蕴含/等价/矛盾链接与障碍提醒；0.14.0 起 claim 可带 `parts`（子主张各自 status）、`review`（逐项 verdict + corrections）与 `scripts`，用 `claim_review{id, review}` 记录复核（不改状态）；`status=proved`（claim 或任一 part）需 `review.status=passed` 或 `userApproved:true`，否则 `PNP_REVIEW_REQUIRED`；`claim_list` 可按 `reviewStatus`/`needsReview` 过滤；复核与 userApproved 都是自报标签。`pnp_lfp` 求正 Datalog 最小不动点；`pnp_circuit` 做 NAND 公式/DAG、ANF、统计与 small permanent。它们依次用 `help`/`examples` 查动作；路径不是证明，有限模型不是渐近下界，正 Datalog 不是完整 FO(LFP)。

太和的深度领域记录（事故未遂、档案密文、工程选项与 `bio`、概念澄清、自省经权、行动复核、实践路径）不再需要额外安装太和；用 `weiyang_taihe`。旧台账在 `.dsh/taihe/sessions`，同 session id 可读；不自动迁入 `.dsh/weiyang/ledger.json`。删除太和插件前先备份旧台账（若要保留）。

## 0.1 把结论落成可执行验证（weiyang_verify）

当结论需要被脚本、CI 或下一位审阅者复核时，不要只写“已验证”：

1. 写 `claim`、`scope`、可判定的 `criteria`；
2. 用 `checks` 做确定性检查（`check`/`pnp-lfp`/`pnp-circuit`），每项都写 `expect` 断言；不要空泛地信任执行成功；
3. 用 `evidence` 记录证据文件或文本及可选 `sha256`，把来源固定到字节；
4. 需要人工判断时写 `reviews` 的 `approve`/`reject`/`abstain`，但承认它是自报标签，不是独立背签；
5. 需要运行测试或命令时，用 `command` 检查，并且只在显式 `allowCommands:true`/`--allow-commands` 下运行；先读命令，确认无凭据、无越界写入；
6. 检查报告：required 项全通过才是 `passed`；任一 required 失败为 `failed`；命令未授权、审阅弃权、处理器缺失等未验证项为 `blocked`。
7. 复跑对账：`command` 结果带全量 `stdoutSha256`/`stdoutBytes`；把记录的期望输出哈希写进 `expect`，输出变了就 `failed`（可用 `weiyang_verify{op:"example", variant:"numeric-repro"}` 看模板）。哈希相等只表示字节相同，不证明脚本逻辑或数值为真。

数值/脚本复核的三个习惯（来自 22 轮本地研究；是倾向，不是强制流程）：①关键数值至少用第二个独立实现复算，小输入全枚举对拍，特别查位序、掩码与边界；②报极值前先看全分布，别让过滤条件或上限把“没看到”当成“不存在”；③有限 w 的检查只写成有限范围，渐近改进/下界要另给极限论证；写“否定”前先分清对象是单个候选、子类还是全家族。完整卡片见 `weiyang_method{op:"brief", situation:"数值复核"}`，相关 id：`dual-implementation-recompute`、`bit-layout-audit`、`unfiltered-enumeration`、`finite-vs-asymptotic`、`scope-implication-audit`、`review-correction-loop`。

Node API/CLI 使用同一计划：`@dsm93721/dsh-weiyang-engineering/verify` 与 `weiyang-verify`。`passed` 仍未证明计划外主张，也不验证证据真实性或审阅者独立性。

## 0.2 先调方法卡，再展开推理（weiyang_method）

当一个问题需要判断框架、但当轮不该重写一整篇方法论时：

1. `weiyang_method{op:"map"}` 看 26 张方法卡和 ID；
2. `weiyang_method{op:"brief", situation:"...", stage:"probe"}` 取回 `text`：一句话、方法原语、先问、动作、守卫、下一步和已有工具落点；
3. 只把 `text` 里的问题与动作当作待检验项；需要换框架时用 `methods` 显式指定；
4. 主张需要结构自检时，用 `weiyang_method{op:"audit", claim:"...", methods:[...]}` 补齐缺失字段；`ready` 只是结构齐全，不是“已证明”；
5. 真正的验证交给 `weiyang_verify`，多轮探究交给 `weiyang`，领域案卷交给 `weiyang_taihe`。

选择器是确定性的关键词/阶段匹配，不理解语义；它给的是起点，不替代领域证据、实验或独立审阅。

## 1. 从回答转向可判别的下一步

不要一上来写大综述。先回答三个问题：

1. 这个任务真正要决定什么？成功和失败各看什么可观察信号？
2. 现在最强、最有依据的现状基线是什么？谁在承担它的成本？
3. 哪一个探针最可能区分竞争假设？

若用户只是问一个可查的事实，直接查、直接答；只有高代价、多轮、真实分歧或需要交接的任务才开战役。

## 2. 布势（campaign.open）

- **问题**写成一句可判别的话；“提高/优化/研究一下”不是问题。
- **赌注**写明这个答案会改变什么决定、花谁的时间或资源。
- **非目标**至少写一个；防止任务膨胀。
- **现状基线**写最强替代方案，而不是稻草人；如果不采用现状，也要把它列入 decision 的 options。
- **竞争组合**至少一个 primary 与一个 rival/null；先验给区间。把“什么都不做/没效果”和“竞争解释”当一等假设。
- **预算**写轮次、成本单位、允许的连续无实质进展轮数。成本单位由你定义（例如一次实验批次、一次外部调用、一个人时），关键是先固定、后记账。
- **证伪条件**要能观察到；避免“结果不显著”这类事后可重解释的说法。

## 3. 选探针（probe.plan）

选择下一个可独立检验的探针；不按成本或速度自动排序。

- 先用现成基线、开放代码、论文、小数据或旧记录；超过几分钟的新实验先做这一步。
- 先写 `predictions.ifTrue` 与 `ifFalse`，并写出 `stopIf`；预测要在观察之前。
- 写清这个探针如何区分竞争假设，以及什么结果会改变下一步判断；不要把自信程度当判别力。
- `costUnits` 要与预算一致，只用于成本闸门；不要把它或速度当作自动排序分数。
- 可以同时推进 2–3 条独立可检验的探针，但不要用更多臂掩盖没有判别力。
- 若没有现成基线或可行探针，先 forge 一个可验证的小工具/仪器，而不是直接上重型实验。

`next` 按 `probe.plan` 的登记顺序给出已计划探针；若你有更强理由（例如合规、机会窗口、伦理），在 cycle 或 decision 中写清，而不是改写自动排序。

## 4. 取证与区间信念（probe.result / weiyang_check）

- 观察：实际看到了什么，包含失败、噪声、缺失、意外结果。
- 来源：数据/文件/对象的定位；来源与观察分开。
- 访问：direct（直接观察/原件）、surrogate（影印/转录/代理）、reported（他人报告）、model（模型输出）、other；标注质量 strong/moderate/weak。
- 似然：`likelihood.ifTrue` 是“若目标假设为真，看到这个结果的可能性区间”，`ifFalse` 是“若目标假设为假”。它们是条件概率，不是先验，也不是“结果多显著”。
- 先验、似然、后验都保留区间：`weiyang_check{bayes:update}` 给后验区间和方向。区间宽说明输入信息弱，不应被展示成精确点估计。
- 方向为 supports/weakens 只是相对于先验区间的条件更新；不是证明、也不是“接受/拒绝”的统计检验。
- 不要把模型输出、自报验证或单次小样本当独立证据；负结果与“没测出来”都要记录。

## 5. 对辩与审查（contest）

在做出会影响资源、方向或他人的决定前：

1. 写出**最强**反方解释，不是最容易打倒的稻草人。
2. 给出它成立的证据条件；问“什么观察会让我们改主意”。
3. 重要结论用 fresh 上下文、独立复算或反例搜索核查；不要把“另一个子代理同意”当独立验证。
4. `reviewer=fresh/other` 仍只是自报标签；身份、独立性与能力不被工具验证。
5. 有未决异议就保持 open；在 decision 中逐条接受、拒绝并给理由，或明确压过并保留异见。禁止用投票、人数、权威口气制造一致。

## 6. 取舍（decision）

- 选项中必须有一个 statusQuo（现状/不作为）基线，写它的成本与风险；不要把现状当中立。
- 选择便宜、可逆、能提供信息的行动优先；不可逆行动必须写 compensation 与绊线。
- 写明 assumptions（如果错了会怎样）、tripwires（早期信号→响应→负责人）、stopLine 与 reviewTrigger。
- 每个 open 异议都要写 disposition：accepted（作为限制承担）、rejected（说明为何不成立）、overridden（明确压过及其代价）。不接受“以后再说”式的静默遗漏。
- 决定的原子写入会把这些异议标为 addressed（保留处置历史与关联 decision ID），因此它们不再阻塞下一次 `next`；这表示“已在决定中处置”，不表示异议被证明错误。
- 决定后不要改原记录；新证据用新的 decision / cycle 说明改了什么。

## 7. 预算、停滞与停止线（cycle）

一轮结束时写 cycle：学到什么、是否产生了新实质信息、有什么 blocker、下一步。`newSubstantive=false` 会累积停滞计数。

- 轮次用尽或成本用尽：交接/暂停；不要偷偷加预算或改名重启同一目标。若确有理由继续，只能用 `campaign.update{action:"amendBudget", budget:{rounds,costUnits,staleRounds}, note:"..."}` 明示追加；轮次/成本只能上调，追加会保留 `budgetHistory`。
- 轮次耗尽后 `probe.plan` 会拒绝新探针（已计划探针仍可收尾）；追加预算后才会重新开放。成本耗尽且无已计划探针时同理。
- 连续无实质进展达到 staleRounds：触发方向评估；优先改轨、暂停或移交，不继续堆同类实验。
- 不要把“写了很多记录/调用了很多工具/换了新名字”当作实质进展。
- 若决定加预算或突破停止线，建议先用 `decision` 记录至少两个备选、代价、复原条件与复核人，再以 `amendBudget` 明示追加；这是新决定，不是默许。工具真正强制的只有 `note`（自报理由），它不证明用户已批准；不要把它写成“已获批准”。

## 8. 自造仪器（forge）

自造工具是探究的一部分，但不要变成工具癖：

- 先写要解决的问题、接口、最小用法、成本、限制和负责人。
- 验证状态（idea/prototype/verified/retired）是自报；写明实际跑过什么、没跑什么。
- 仪器本身验证通过 ≠ 总目标通过；不要把局部 PASS 升格成系统成功。
- 优先复用、微调现有工具；工具多不等于能力强。记录它退役或失败的原因，留下可复用部件。

## 9. 预测与校准（forecast / forecast.resolve）

- 只对**有明确判据与期限**的事情登记概率；先登记，后看结果。
- 概率是“在你当前信息下，你会给这个事件多少下注赔率”，不是随口形容“很可能”。
- 结算时写 outcome 与证据；Brier 越低越好，但小样本、选择偏差与自报结算会限制解释。
- 校准是学习“自己在哪类问题上过于自信/保守”，不是给代理打分或认证；不要把 skillScore 当真理。

## 10. 交接（brief / handoff）

交接至少包含：

- 问题、现状基线、成功/证伪判据；
- 竞争假设与当前区间；
- 在跑/已完成探针及结果；
- 未决异议、未结算预测、已登记仪器；
- 预算使用、停止线、最近决定与绊线；
- 明确的 nextAction 与负责人。

`handoff` 会写入自包含的 `openItems` 快照：campaign 摘要、全部假设/探针/异议、最新决定与绊线、相关仪器、未决预测对象数组、预算与校准，以及 mode/openObjections/plannedProbes/openHypotheses 等开放项；不需要另读 `next` 才能还原这些内容。brief 是读取视图，不会替代记录。接收者要复述未竟项与阻断项；未解除的阻断保持阻断。

## 11. 常见失败模式

- 只记成功结果、不记负结果；把 null 结果写成“还需要研究”。
- 先做重实验，再补一个事后解释。
- 不写现状基线，把不作为当“没有方案”。
- 把模型生成、自报测试、单一来源当独立验证。
- 连续原样重试同一失败调用；收到 `WEIYANG_SCAR_BLOCKED` 后应先改变做法、检查条件，或显式查看/豁免疤痕。
- 因为一个探针支持假设就提高预算或跳过对辩。
- 未决异议在交接时消失；决定后补写理由。
- 把 Brier/预算/置信区间当客观分数或承诺。
- 工具越造越多，问题没有变窄。

## 12. 专业边界

个人宗教/牧养、法律、医疗、安全或危机事项先说明权限，给即时安全步骤并转介合格当地专业人士或机构，不以台账记录替代专业判断。不要记录凭据、密钥或第三人隐私。
