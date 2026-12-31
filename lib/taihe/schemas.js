// Operation schemas for the single `taihe` dispatcher. These are validated in
// code (field-level feedback) and documented through `taihe{op:"map"}`; the
// outer tool schema stays intentionally small.
import { LIMITS, validateSchema, validationFailure } from './core.js';

const str = (description, { min = 1, max = LIMITS.text, pattern } = {}) => ({
  type: 'string',
  ...(min > 0 ? { minLength: min } : {}),
  maxLength: max,
  ...(pattern ? { pattern } : {}),
  ...(description ? { description } : {}),
});
const short = (description) => str(description, { max: LIMITS.short });
const artifact = (description) => str(description, { max: 240 });
const item = (description) => str(description, { max: LIMITS.item });
const requestId = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$', maxLength: 120, description: '可选幂等键。' };
const subject = { type: 'string', minLength: 1, maxLength: LIMITS.subject, description: '可选 subject；默认 default。' };
const arr = (items, description, min = 0, max = LIMITS.list) => ({
  type: 'array',
  items,
  ...(min > 0 ? { minItems: min } : {}),
  maxItems: max,
  ...(description ? { description } : {}),
});
const obj = (properties, required = [], description) => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
  additionalProperties: false,
  ...(description ? { description } : {}),
});
const bool = (description) => ({ type: 'boolean', ...(description ? { description } : {}) });
const num = (description) => ({ type: 'number', ...(description ? { description } : {}) });
const en = (values, description) => ({ type: 'string', enum: [...values], ...(description ? { description } : {}) });

const REQUEST_KIND = en(['general', 'academic', 'personal_religious', 'personal_legal_medical_safety', 'crisis'], '默认 general；个人/危机类须给转介信息，修订不得降级。');
const FORMAT = en(['text', 'json'], 'text 或 json；默认 text。');

const LEVEL = obj({ level: en(['individual', 'community', 'institution', 'society', 'global', 'other']), effect: str('该层级的影响/约束。') }, ['level', 'effect']);
const EMPIRICAL = obj({ claim: str('事实主张。'), status: en(['untested', 'tested', 'contested', 'unknown']) }, ['claim', 'status']);
const VALUE = obj({ value: str('价值/规范前提。'), basis: str('依据。') }, ['value', 'basis']);

const FRAME = obj({
  requestId,
  caseId: short('修订已有案卷时提供；新建时省略。'),
  revisionReason: str('修订时必填：为什么改。'),
  title: short('案卷标题。'),
  question: str('真正要回答/决定的问题。'),
  scope: str('纳入范围与适用边界。'),
  nonGoals: arr(item('明确不做的事。'), '至少 1 项非目标。', 1),
  stakeholders: arr(item('受影响或相关的角色/人。'), '至少 1 项。', 1),
  levels: arr(LEVEL, '至少 2 个不同层级，level 不得重复。', 2, 8),
  empiricalClaims: arr(EMPIRICAL, '至少 1 项事实主张及其所报状态。', 1),
  valuePremises: arr(VALUE, '至少 1 项价值/规范前提及依据。', 1),
  successCriteria: arr(item('可观察/可复核的成功判据。'), '至少 1 项。', 1),
  falsifier: str('什么结果/证据会推翻方案或判断。'),
  stopLine: str('预算、时限或何时停止/转介/重评。'),
  owner: short('对此事负责的角色/人。'),
  requestKind: REQUEST_KIND,
  referralTo: str('个人/危机类必填：应转介的专业人士、机构或紧急支持。'),
  referralNextStep: str('个人/危机类必填：转介前/后的具体下一步与停止条件。'),
}, ['title', 'question', 'scope', 'nonGoals', 'stakeholders', 'levels', 'empiricalClaims', 'valuePremises', 'successCriteria', 'falsifier', 'stopLine', 'owner']);

const CLAIM = obj({
  id: short('可选：本次调用内唯一的 claim id。'),
  claim: str('主张/观察本身。'),
  kind: en(['observation', 'document', 'testimony', 'tradition', 'statistic', 'precedent', 'inference', 'assumption'], '证据类型。'),
  source: str('来源或“未提供”；不编造。'),
  access: en(['direct', 'secondary', 'recalled', 'unverified'], '你实际如何接触来源。'),
  check: en(['corroborated', 'single-source', 'contradicted', 'unverified', 'unknown'], '核验/交叉状态（自报）。'),
  speaker: short('证词或传述的具名来源标签（可选）。'),
}, ['claim', 'kind', 'source', 'access', 'check']);

const PROVENANCE = obj({
  collection: str('集本/著作/档案名。'),
  locator: str('集本内定位（卷/章/节/页/编号）。'),
  route: arr(item('传述路线环节；未知环节写“未知/未提供”。'), '1–30 个路线环节。', 1, 30),
  transmission: en(['mutawatir', 'ahad', 'unknown'], '所报传述类别。'),
  grading: en(['sahih', 'hasan', 'daif', 'mawdu', 'disputed', 'unknown'], '所报鉴评等级；未知写 unknown。'),
  gradedBy: str('具名鉴评者/机构/出版物；grading 非 unknown 时必填，不得写 self/AI/助手/模型。'),
  gradingLocator: str('鉴评所在的著作/版本/页码/条目；grading 非 unknown 时必填。'),
  corroboration: arr(item('所报佐证传述或旁证。'), '可选佐证。', 0, 20),
}, ['collection', 'locator', 'route', 'transmission', 'grading']);

const EVIDENCE = obj({
  requestId,
  caseId: short('案卷 id。'),
  claims: arr(CLAIM, '1–20 条主张/观察。', 1, 20),
  provenance: PROVENANCE,
  counterEvidence: arr(item('最强反证或反向检查。'), '至少 1 项。', 1, 20),
  unknowns: arr(item('未知/未核验的缺口。'), '至少 1 项。', 1, 20),
  test: str('下一步判别测试或已做测试。'),
  provisional: str('当前暂定判断（不是已证结论）。'),
  stance: en(['established', 'provisional', 'unresolved'], 'established 需全部直接且交叉核验、无矛盾；否则 provisional/unresolved。'),
  supersedes: short('可选：同案旧 evidence id；须给 changeReason。'),
  changeReason: str('取代旧记录的原因。'),
}, ['caseId', 'claims', 'counterEvidence', 'unknowns', 'test', 'provisional', 'stance']);

const INFERENCE = obj({
  subject: item('所依/宗法（paksa）。'),
  sadhya: item('所立性质（sadhya）。'),
  hetu: item('能立之因（hetu）。'),
  pakshadharmata: bool('因是否在所依上成立。'),
  pakshaBasis: str('为何因在所依上成立；未知写“未知/未提供”。'),
  vyapti: str('遍充：凡有因处皆有所立的表述。'),
  vyaptiBasis: str('为何例证支持该遍充、尚有哪些反例未排除。'),
  examples: arr(obj({
    case: item('例证名称/描述。'),
    hasHetu: bool('该例是否有因。'),
    hasSadhya: bool('该例是否有所立。'),
  }, ['case', 'hasHetu', 'hasSadhya']), '至少 1 个例证；须有同有或同无见证，不得有“因有而所立无”的反例。', 1, 12),
}, ['subject', 'sadhya', 'hetu', 'pakshadharmata', 'pakshaBasis', 'vyapti', 'vyaptiBasis', 'examples']);

const TEST = obj({
  requestId,
  caseId: short('案卷 id。'),
  kind: en(['inference', 'experiment', 'objection', 'reply', 'distinction', 'concession'], '推理/实验/异议/答复/区分/让步。'),
  claim: str('所立结论、异议或回应本身。'),
  speaker: short('发言者标签；默认 caller。'),
  targetId: short('objection/reply/distinction/concession 必填：同案已有记录 id。'),
  inference: INFERENCE,
  falsifier: str('实验或判断的反证条件。'),
  evidence: arr(item('证据引用。'), '可选证据引用。', 0, 20),
  result: en(['pending', 'pass', 'fail', 'inconclusive'], '检验状态；pass 须有不空 evidence。'),
  counterexample: str('已发现的反例；与 result=pass 冲突时拒绝。'),
}, ['caseId', 'kind', 'claim']);

const SENSE = obj({
  label: short('义项标签（本次唯一）。'),
  mark: str('判别标准：该义项下什么算、什么不算；不同义项的 mark 不得相同。'),
  example: str('典型正例。'),
  boundary: str('边界/近失例：按该标准最容易被误收或误排的案例。'),
}, ['label', 'mark', 'example', 'boundary']);

const CLARIFY = obj({
  requestId,
  caseId: short('案卷 id。'),
  term: short('需要澄清的术语/短语。'),
  stakes: str('什么决定、主张或代价取决于这一区分；说明为何不是无谓的口舌之争。'),
  senses: arr(SENSE, '2–6 个可区分义项；label 与 mark 均须唯一。', 2, 6),
  outcome: en(['adopt', 'distinguish', 'suspend'], 'adopt=采用一个工作义；distinguish=保留并区分多义；suspend=暂不裁决。'),
  chosen: short('outcome=adopt 必填：采用义项的 label；规范化后须匹配某个 sense.label。'),
  justification: str('outcome=adopt/distinguish 必填：选择或并存的理由；suspend 不接受此字段。'),
  disambiguation: str('outcome=distinguish 必填：在什么语境/判据下使用哪个义项。'),
  missing: str('outcome=suspend 必填：仍缺的证据、论证或用法调查。'),
  cost: str('该结果或暂缓的代价、被排除的用法或受影响者。'),
  reopenIf: str('何种新案例、证据或后果会重新打开这次澄清。'),
}, ['caseId', 'term', 'stakes', 'senses', 'outcome', 'cost', 'reopenIf']);

const INCIDENT_FACTOR = obj({
  factor: item('促成因素：人、技术、组织、环境或时间压力等；不要写成单一“根因”。'),
  evidence: item('支持该因素的观察、记录或推断依据。'),
}, ['factor', 'evidence']);
const INCIDENT_ACTION = obj({
  action: item('纠正或预防行动。'),
  owner: short('负责人或角色。'),
  due: short('期限或检查点。'),
  verification: str('如何验证行动有效。'),
  verificationEvidence: item('可选：已取得的验证证据；closed-reported 时逐项必填。'),
}, ['action', 'owner', 'due', 'verification']);
const INCIDENT = obj({
  requestId,
  caseId: short('案卷 id。'),
  kind: en(['incident', 'near_miss', 'latent_condition', 'drift'], 'incident=实际后果；near_miss=未造成后果的险情；latent_condition=潜伏缺陷；drift=偏离被逐渐正常化。'),
  event: str('发生了什么、差点发生什么，或发现了什么潜在条件/偏离。'),
  impact: str('实际后果与影响范围；没有观察到后果也要明确写“未观察到影响”。'),
  detection: str('如何被发现：观察、报警、审计、外部报告或事后追溯。'),
  containment: str('即时遏制、隔离或恢复措施；没有采取也要如实写明。'),
  contributingFactors: arr(INCIDENT_FACTOR, '0–20 个促成因素；open/investigating/mitigated 可省略，closed-reported 至少 1 项。', 0, 20),
  correctiveActions: arr(INCIDENT_ACTION, '0–20 项纠正/预防行动；open/investigating/mitigated 可省略，closed-reported 至少 1 项且逐项给出 verificationEvidence。', 0, 20),
  whatWorked: str('closed-reported 必填：探测、遏制、协作或冗余中哪些起了作用；无则如实说明。'),
  status: en(['open', 'investigating', 'mitigated', 'closed-reported'], '自报状态；closed-reported 只是“报告完成”，不是独立证明。'),
  evidence: arr(item('可回查的记录、日志、观察或外部证据。'), '1–20 项；没有文件证据时如实写观察来源。', 1, 20),
  nextStep: str('下一步、负责人/检查点。'),
  reopenIf: str('何种新证据、复发或偏差会重开此记录。'),
  supersedes: short('可选：同案旧 incident id；须同时给 changeReason。'),
  changeReason: str('supersedes 必填：为何更新或重开。'),
}, ['caseId', 'kind', 'event', 'impact', 'detection', 'containment', 'status', 'evidence', 'nextStep', 'reopenIf']);

const ARCHIVE_LAYER = obj({
  layer: en(['object', 'custody', 'transcription', 'translation', 'decipherment', 'interpretation'], 'object=实物/载体；custody=保管链；transcription=转录；translation=翻译；decipherment=破译；interpretation=解释。'),
  state: en(['direct', 'surrogate', 'reported', 'partial', 'contested', 'missing', 'not-done'], '你对该层的实际依据/状态（自报）：直接/替代品/他人报告/部分/争议/缺失/未做。'),
  note: str('该层的具体依据、谁报告、已知缺口；不要用其余层代替。'),
}, ['layer', 'state', 'note']);
const ARCHIVE_TEST = obj({
  test: str('能区分候选解释与竞争解释的检验/观察。'),
  ifClaim: str('若候选解释成立，预期看到什么。'),
  ifRival: str('若竞争解释成立，预期看到什么。'),
}, ['test', 'ifClaim', 'ifRival']);
const ARCHIVE = obj({
  requestId,
  caseId: short('案卷 id。'),
  kind: en(['manuscript', 'inscription', 'cipher', 'object', 'image', 'report', 'rumor', 'other'], '档案/线索类型。'),
  title: short('可识别的标题；不要用夸大结论替代名称。'),
  repository: short('馆藏、持有人、发布渠道或来源；未知明确写 unknown。'),
  locator: short('架号、卷页、图版号、档案编号或 URL。'),
  access: en(['original', 'direct-image', 'surrogate', 'transcript', 'secondary', 'rumor', 'unknown'], '你实际接触对象的方式。'),
  layers: arr(ARCHIVE_LAYER, '2–6 个互异层次；必须包含 interpretation 和至少一个非解释层。', 2, 6),
  claim: str('候选解释或待检验主张；尚未形成主张也要明确写出。'),
  rivalExplanations: arr(item('至少一个竞争解释：伪造、误读、误译、年代错置、普通来源等。'), '1–6 个竞争解释。', 1, 6),
  tests: arr(ARCHIVE_TEST, '1–6 个有区分力的检验；ifClaim 与 ifRival 不得相同。', 1, 6),
  useLimit: str('当前允许如何使用；例如“仅作研究线索，暂不作证据”。'),
  references: arr(item('可选来源引用、链接或档案编号。'), '0–20 项。', 0, 20),
  supersedes: short('可选：同案旧 archive id；须给 changeReason。'),
  changeReason: str('supersedes 必填：为何更新记录。'),
  reopenIf: str('何种新证据、访问、检验或公开会重开。'),
}, ['caseId', 'kind', 'title', 'repository', 'locator', 'access', 'layers', 'claim', 'rivalExplanations', 'tests', 'useLimit', 'reopenIf']);

const DESIGN_TEST = obj({
  test: str('实际做过的检验、试验或部署观察；不要用意图代替已做。'),
  trial: str('可选：同一试验协议的试次/地点/批次；重复协议用不同 trial 区分。'),
  result: str('实际结果/观察；未做或未知也要明确写。'),
  evidence: str('可选：结果依据、引用、数据位置或见证；piloted/adopted 至少一项须有。'),
  comparison: str('可选：对照或基线（非仿生方案、普通工程优化、空白/无处理等），说明结果是与什么比较。'),
}, ['test', 'result']);
const DESIGN_MAINTENANCE = obj({
  owner: short('谁负责日常维护、备件补充与人员接替（角色/岗位，不必写个人隐私）。'),
  spares: arr(item('关键备件/耗材及其来源或可制造性。'), '1–8 项互异备件/耗材。', 1, 8),
  interval: short('检查/更换周期或触发条件。'),
  detection: short('谁通过什么信号发现失效、性能下降或转嫁代价。'),
}, ['owner', 'spares', 'interval', 'detection']);
const BIO_SOURCE = obj({
  organism: short('生物/类群/生态系统名称；注明学名或范围，不要把“自然”当单一来源。'),
  level: en(['organism', 'behavior', 'ecosystem', 'other'], '学习层次：生物体/行为/生态系统/其他（如 bionic 装置）。'),
  feature: short('被学习的结构、行为、过程或关系。'),
  evidenceStatus: en(['observed', 'literature', 'disputed', 'unverified'], '本轮自报来源状态：直接观察/文献/有争议/未核。'),
  references: arr(item('可选：该生物来源的一手/二手引用、链接或馆藏定位。'), '0–8 项互异引用。', 0, 8),
}, ['organism', 'level', 'feature', 'evidenceStatus']);
const BIO_MAPPING = obj({
  from: short('生物侧特征或关系。'),
  to: short('工程侧对应部件、过程或参数。'),
  relation: en(['form', 'mechanism', 'process', 'system'], '映射类型：形态/机制/过程/系统。'),
}, ['from', 'to', 'relation']);
const BIO_ATTRIBUTION = obj({
  status: en(['untested', 'cannot-distinguish', 'controlled', 'disputed'], '归因状态：未测/不能区分生物启发与普通优化/有对照/有争议；不是“仿生认证”。'),
    note: str('归因依据或限制；controlled 时须同一项 tests 同时带 comparison 与非空 evidence；不能区分/有争议时也须说明。'),
}, ['status', 'note']);
const BIO = obj({
  source: BIO_SOURCE,
  function: str('该特征在原生物体/生态系统中的功能与语境，不是给人的功能。'),
  mapping: arr(BIO_MAPPING, '1–8 项生物—工程映射；是否成立不能由字段判定。', 1, 8),
  mismatch: arr(item('尺度、材料、介质、环境、载荷、寿命、制造、成本等差异。'), '1–8 项互异差异/未迁移项。', 1, 8),
  attribution: BIO_ATTRIBUTION,
  claim: str('可选：声称的性能/可持续收益；只作声称，不当作事实，可与 tests 对应。'),
}, ['source', 'function', 'mapping', 'mismatch', 'attribution']);
const DESIGN = obj({
  requestId,
  caseId: short('案卷 id。'),
  kind: en(['artifact', 'process', 'infrastructure', 'system', 'tool', 'other'], '工程选项类型。'),
  title: short('可识别的选项/试验名称；不要用口号替代。'),
  problem: str('它试图解决的具体问题；不要用愿景替代。'),
  context: str('地点/社区/时期/使用场景；这些决定可迁移性。'),
  scale: str('实际或声称的尺度（家庭/村落/区域/全球等）及已知限制。'),
  status: en(['concept', 'prototype', 'piloted', 'adopted', 'abandoned', 'shelved'], '自报阶段：概念/原型/试点/已采用/放弃/搁置。'),
  constraints: arr(item('关键约束：材料、能源、资本、法规、地理、技能、时间等。'), '1–12 个互异约束。', 1, 12),
  resources: arr(item('依赖的材料、能源、水、资金、供应链或外部服务。'), '1–12 个互异资源/输入。', 1, 12),
  skills: arr(item('建造/操作/维修需要的技能，以及谁掌握或能否传授。'), '1–8 个互异技能项。', 1, 8),
  maintenance: str('维护方案的文字说明：日常检查、备件/耗材、责任、交接与失效发现；与 maintenancePlan 一起记录。'),
  maintenancePlan: DESIGN_MAINTENANCE,
  failureModes: arr(item('主要失效模式、副作用或转嫁的代价。'), '1–8 个互异失效模式。', 1, 8),
  tests: arr(DESIGN_TEST, '0–6 项试验/部署观察；本字段可省略。prototype/piloted/adopted 至少 1 项；piloted/adopted 至少 1 项有 evidence；概念/放弃/搁置可省略。', 0, 6),
  bio: BIO,
  conditions: arr(item('要成立/推广所需的可观察条件（技术、经济、社会、制度）；不是愿望。'), '1–8 个互异条件。', 1, 8),
  rivals: arr(item('竞争性的主流或其他替代方案；不得与 title 相同。'), '1–6 个互异方案；至少一个，且不得等于 title。', 1, 6),
  salvage: str('即使未采用/失败仍值得保留的知识、部件、方法或反例；没有已知价值或仅属声称时如实写并说明依据，不强行找亮点。'),
  statusReason: str('abandoned/shelved 必填：为何停止/搁置；其他状态不应填。'),
  useLimit: str('当前允许如何使用这条记录；如“仅概念”“仅试验”“不要外推到其他尺度”。'),
  references: arr(item('可选来源/链接/文献/试验记录。'), '0–20 项。', 0, 20),
  supersedes: short('可选：同案旧 design id；须给 changeReason。'),
  changeReason: str('supersedes 必填：为何更新记录。'),
  reopenIf: str('何种新证据、资源、价格、制度或试验会重开。'),
}, ['caseId', 'kind', 'title', 'problem', 'context', 'scale', 'status', 'constraints', 'resources', 'skills', 'maintenance', 'maintenancePlan', 'failureModes', 'conditions', 'rivals', 'salvage', 'useLimit', 'reopenIf']);

const PERSPECTIVE = obj({ lens: short('视角标签（本次唯一）。'), claim: str('该视角的主张。'), reason: str('理由。'), interest: str('该视角的利益/关切。') }, ['lens', 'claim', 'reason', 'interest']);
const OPTION = obj({ proposal: str('备选方案（本次唯一）。'), benefit: str('收益。'), cost: str('代价/风险。'), evidence: str('依据。') }, ['proposal', 'benefit', 'cost', 'evidence']);
const AFFECTED = obj({
  who: short('受影响者或群体。'),
  standing: en(['present', 'absent', 'unrepresented', 'unknown'], '在场/缺席/未被代表/未知。'),
  benefits: str('所得。'),
  costs: str('成本/风险。'),
  risk: str('最坏风险。'),
  power: en(['more', 'equal', 'less', 'unknown'], '相对权力。'),
}, ['who', 'standing', 'benefits', 'costs', 'risk', 'power']);
const DISSENT = obj({
  concern: str('异议内容。'),
  lens: short('异议来源视角。'),
  status: en(['open', 'addressed', 'unresolved'], 'open 未决 / addressed 已回应 / unresolved 未解。'),
  response: str('回应或“尚无回应”。'),
}, ['concern', 'lens', 'status', 'response']);
const TWOFOLD_CELL = obj({
  assessment: en(['positive', 'mixed', 'negative', 'unknown']),
  evidence: str('证据/理由。'),
  gap: str('缺口。'),
}, ['assessment']);
const TWOFOLD = obj({
  individualMaterial: TWOFOLD_CELL,
  individualSpiritual: TWOFOLD_CELL,
  collectiveMaterial: TWOFOLD_CELL,
  collectiveSpiritual: TWOFOLD_CELL,
}, ['individualMaterial', 'individualSpiritual', 'collectiveMaterial', 'collectiveSpiritual'], '个人/集体×物质/意义四格；意义侧不是超自然测量。');

const COUNCIL = obj({
  requestId,
  caseId: short('案卷 id。'),
  question: str('本次要磋商/决定的具体问题。'),
  commonGround: str('各方共同接受或至少不争议的前提。'),
  perspectives: arr(PERSPECTIVE, '2–6 个不同视角；lens 与 claim 均唯一。', 2, 6),
  options: arr(OPTION, '2–6 个备选；proposal 唯一。', 2, 6),
  affected: arr(AFFECTED, '1–20 个受影响者/群体。', 1, 20),
  unheard: arr(item('未被听到/缺席/未被代表的声音。'), '至少 1 项；没有则如实说明查过什么。', 1, 20),
  dissent: arr(DISSENT, '至少 1 项逐条异议；没有真实分歧也如实说明。', 1, 20),
  synthesis: str('综合理由；不得用“共识”抹去分歧。'),
  status: en(['open', 'provisional', 'recommended'], 'recommended 不得留 open；unresolved 须给 overrideReason。'),
  overrideReason: str('带着未解异议仍推荐的理由。'),
  nextStep: str('下一步与负责人。'),
  reviewTrigger: str('何时/何证据触发复核。'),
  twofold: TWOFOLD,
}, ['caseId', 'question', 'commonGround', 'perspectives', 'options', 'affected', 'unheard', 'dissent', 'synthesis', 'status', 'nextStep', 'reviewTrigger']);

const EXCEPTION_OPTION = obj({
  action: item('备选行动/判断。'),
  follows: en(['norm', 'exception'], '守常或行权。'),
  risk: item('该备选的风险/代价。'),
}, ['action', 'follows', 'risk']);

const REFLECT = obj({
  requestId,
  caseId: short('案卷 id。'),
  kind: en(['self', 'exception', 'repair'], 'self=自省；exception=经权；repair=修复。'),
  act: str('kind=self：已行或将行之事。'),
  claim: str('kind=self：对自己或他人陈述的理由。'),
  interest: str('kind=self：自身利益/所得或所避。'),
  excuse: str('kind=self：最方便/最体面的借口。'),
  power: str('kind=self：自己的权力位置与对方脆弱性。'),
  costBearers: arr(item('costBearers。'), 'kind=self：代价承担者。', 0, 20),
  counterEvidence: str('kind=self：反证或他者视角。'),
  affected: arr(item('受影响者。'), 'kind=self/exception：至少 1 项。', 0, 20),
  ifUnobserved: str('kind=self：若无人知晓/不受罚会怎样。'),
  relinquish: str('kind=self：若证据相反，愿放下什么。'),
  safeguards: arr(item('safeguards。'), 'kind=self：保护受影响者与边界的安全护栏。', 0, 20),
  falsifier: str('kind=self/exception：会推翻此判断/用权的证据。'),
  assessment: en(['aligned', 'strained', 'unclear'], 'kind=self：自评，不是验证结论。'),
  correction: str('kind=self（非 aligned 必填）/repair：修正。'),
  norm: str('kind=exception：通常应守的常经。'),
  exception: str('kind=exception：具体权因/例外情境。'),
  options: arr(EXCEPTION_OPTION, 'kind=exception：2–6 个备选（action 唯一）。', 0, 6),
  chosen: str('kind=exception：所选 action，必须与 options 中一条完全一致。'),
  justification: str('kind=exception：为何这样权衡；不是自利借口。'),
  returnToNorm: str('kind=exception 且选择行权时必填：复原条件。'),
  reviewPlan: str('kind=exception：复核安排。'),
  earlier: str('kind=repair：被修正的早先判断/行动。'),
  trigger: str('kind=repair：什么新证据/后果暴露问题。'),
  error: str('kind=repair：具体错在哪里。'),
  harm: str('kind=repair：谁受伤害/损失/风险；无直接伤害也如实写。'),
  repairStatus: en(['none', 'proposed', 'in-progress', 'completed-reported', 'not-possible'], 'kind=repair：修复状态（自报）。'),
  repair: str('kind=repair：具体修复/补偿/道歉/制度改动或为何不能。'),
  nextTest: str('kind=repair：如何验证改变、由谁何时复核。'),
  earlierRecordId: short('kind=repair 可选：同案已有记录 id。'),
  consulted: arr(item('已咨询或应咨询的人/角色。'), 'kind=exception 可选。', 0, 20),
}, ['caseId', 'kind']);

const ACT_PLAN = obj({
  requestId,
  caseId: short('案卷 id。'),
  judgment: str('要落地的判断/洞见。'),
  action: str('具体行动，由谁做什么、何时/在何条件前完成。'),
  owner: short('负责人/角色。'),
  due: short('期限、条件或检查点。'),
  verification: str('如何验证行动发生及效果。'),
  fruitCriteria: arr(item('行动前固定的效果判据。'), '至少 1 项，唯一。', 1, 20),
  falsifier: str('什么观察/结果会表明失败或方向错了。'),
  stopLine: str('何时停止、转介、求专业帮助或重新辨明。'),
  reviewAt: short('何时/在何条件后复核。'),
}, ['caseId', 'judgment', 'action', 'owner', 'due', 'verification', 'fruitCriteria', 'falsifier', 'stopLine', 'reviewAt']);

const CRITERION_RESULT = obj({
  criterion: str('必须与计划中的一条 fruitCriteria 完全一致。'),
  met: bool('该判据是否满足。'),
  basis: str('支持该结论的依据锚点。'),
}, ['criterion', 'met', 'basis']);

const ACT_REVIEW = obj({
  requestId,
  caseId: short('案卷 id。'),
  reviewOf: short('要复核的计划 id。'),
  outcome: en(['observed', 'partial', 'not-observed', 'too-early'], '必须与逐条 met 一致。'),
  criterionResults: arr(CRITERION_RESULT, '必须逐一覆盖原计划的全部 fruitCriteria，不得增改。', 1, 20),
  evidence: arr(item('可回查证据。'), '至少 1 项。', 1, 20),
  followUp: str('下一步、修正或继续观察。'),
}, ['caseId', 'reviewOf', 'outcome', 'criterionResults', 'evidence', 'followUp']);

const PATH_OPEN = obj({
  requestId,
  subject,
  title: short('场域标题。'),
  purpose: str('真正要解决/实践的问题。'),
  scope: arr(item('纳入范围。'), '至少 1 项。', 1),
  nonGoals: arr(item('明确不做的事。'), '至少 1 项。', 1),
  successCriteria: arr(item('可观察/可复核的完成判据。'), '至少 1 项，唯一。', 1),
  stopLine: str('预算、时限或停止条件。'),
  owner: short('负责角色/人。'),
  requestKind: REQUEST_KIND,
  referralTo: str('个人/危机类必填。'),
  referralNextStep: str('个人/危机类必填。'),
}, ['title', 'purpose', 'scope', 'nonGoals', 'successCriteria', 'stopLine', 'owner']);

const PATH_OBSERVE = obj({
  requestId,
  subject,
  observation: str('本次观察/存思内容（作者/调用者自报，未验证）。'),
  basis: str('观察依据；没有外部证据时如实写“自述，未提供证据”。'),
  frame: en(['situation', 'body', 'feelings', 'mind', 'dhammas', 'act', 'reflection', 'readiness'], '可选观察框架。'),
  hindrance: en(['sensual', 'illwill', 'sloth', 'restless', 'doubt'], '可选：本次观察到的五盖模式，仅作记录。'),
  evidence: arr(item('证据引用。'), '可选。', 0, 20),
  notObserved: arr(item('未观察/未测项。'), '可选。', 0, 20),
  next: str('下一步。'),
  meta: { type: 'object', description: '可选传统特有字段（如 root、shou、huohou、fiveStores）；JSON 对象，最多 30 个顶层键。', additionalProperties: true },
}, ['observation', 'basis']);

const PATH_PROPOSE = obj({
  requestId,
  subject,
  artifact: artifact('提案所针对的作品/对象标识。'),
  lane: short('可选：传统/方法内的分道标签，如 cu/jing/qi/shen。'),
  diagnosis: str('从证据到问题的诊断。'),
  proposal: str('具体提案；工具只记录，不自动应用。'),
  falsifier: str('反证或失败判据。'),
  rollback: str('如何回滚。'),
  owner: short('提案负责人。'),
  stopLine: str('停止线/预算。'),
  approval: str('审批记录；只有明确“批准/approved”等正向开头才算已批，pending/待批一律按未批。'),
  evidence: arr(item('提案依据。'), '至少 1 项。', 1, 20),
  appliedEvidence: arr(item('工具外实际变更证据引用。'), '可选；缺此项不能显示“已立”。', 0, 20),
}, ['artifact', 'diagnosis', 'proposal', 'falsifier', 'rollback', 'owner', 'stopLine', 'approval', 'evidence']);

const AUDIT_CHECK = obj({
  id: en(['sensual', 'illwill', 'sloth', 'restless', 'doubt', 'greed', 'aversion', 'delusion', 'evidence', 'counterexample', 'cost', 'safety', 'handoff', 'coverage', 'artifact']),
  status: en(['clear', 'found', 'unchecked'], 'clear=本次未见；found=发现未解问题；unchecked=显式未查。'),
  basis: str('clear/found 必填：依据锚点。'),
  finding: str('found 必填：具体未解发现。'),
  fix: str('found 必填：如何修复/补证。'),
}, ['id', 'status']);

const PATH_AUDIT = obj({
  requestId,
  subject,
  artifact: artifact('被审计的作品/对象标识；交接完成须与交接 artifact 规范化后相等。'),
  protocol: en(['five_hindrances', 'three_poisons', 'delivery', 'custom'], 'five_hindrances / three_poisons / delivery / custom。'),
  scope: arr(en(['sensual', 'illwill', 'sloth', 'restless', 'doubt', 'greed', 'aversion', 'delusion', 'evidence', 'counterexample', 'cost', 'safety', 'handoff', 'coverage', 'artifact']), 'protocol=custom 时必填：3–10 个唯一检查位。', 0, 10),
  checks: arr(AUDIT_CHECK, '1–15 项；同一 id 不得重复。未覆盖协议位或显式 unchecked 都会使 complete=false。', 1, 15),
  auditor: en(['self', 'other', 'fresh'], '默认 self；other/fresh 仍是自报，未验证身份。'),
  reviewer: short('复核者标签；self、缺省或与 author 同标签都会按自审处理。'),
  author: short('作者标签；默认 caller。'),
}, ['artifact', 'protocol', 'checks']);

const RESTATEMENT = { type: ['string', 'array'], items: { type: 'string' }, description: '接收者对 subject/证据/未竟项/阻断/下一步/停止线/验证方法的复述；字符串或字符串数组。' };
const TEST_RESULT = { type: ['string', 'array', 'object'], description: '接收者复核/测试结果（自报，仅作记录）。', additionalProperties: true };

const PATH_HANDOFF = obj({
  requestId,
  subject,
  from: short('转出方。'),
  to: short('接手方。'),
  artifact: artifact('交接的作品/成果标识。'),
  next: str('下一步与责任人。'),
  unfinished: arr(item('未竟项。'), '可选。', 0, 20),
  receiver: short('接收者标识。'),
  receiverAck: bool('是否自报接收者已确认；默认 false。'),
  receiverResponse: en(['accepted', 'declined', 'needs_more', 'pending'], '自报回应；缺省时按 receiverAck 推导。'),
  receiverRestatement: RESTATEMENT,
  receiverTestResult: TEST_RESULT,
  debts: arr(item('未清欠项；本 MVP 无清偿操作。'), '可选。', 0, 20),
}, ['from', 'to', 'artifact', 'next']);

const SUCCESS_RESULT = obj({
  criterion: str('必须与开放场域的一条 successCriteria 完全一致。'),
  met: bool('是否满足。'),
  basis: str('支持满足/未满足的依据锚点。'),
}, ['criterion', 'met', 'basis']);

const PATH_CLOSE = obj({
  requestId,
  subject,
  outcome: en(['delivered', 'stopped', 'handed_off'], 'delivered 须逐项满足全部成功判据且无未清欠项；否则 stopped/handed_off。'),
  summary: str('做了什么、没做什么、为何现在结束。'),
  successResults: arr(SUCCESS_RESULT, 'outcome=delivered 时必填：逐一覆盖全部 successCriteria。', 0, 20),
  debts: arr(item('未清欠项/后续责任。'), '可选。', 0, 20),
  nextOwner: str('handed_off 时必填：接手方。'),
  nextAction: str('handed_off 时必填：接手后的下一步。'),
}, ['outcome', 'summary']);

const LEGACY_SESSION = short('可选：只读另一个会话的旧太和台账；用于卸载太和后查看旧记录，不写入旧会话。');

const STATUS = obj({
  caseId: short('可选：展开一个案卷。'),
  subject: { type: 'string', maxLength: LIMITS.subject, description: '可选：展开一个实践 subject。' },
  format: FORMAT,
  legacySessionId: LEGACY_SESSION,
});

export const OP_SCHEMAS = Object.freeze({
  map: obj({}, [], '只读规则图，无参数。'),
  status: STATUS,
  frame: FRAME,
  evidence: EVIDENCE,
  test: TEST,
  council: COUNCIL,
  clarify: CLARIFY,
  incident: INCIDENT,
  archive: ARCHIVE,
  design: DESIGN,
  reflect: REFLECT,
  'act.plan': ACT_PLAN,
  'act.review': ACT_REVIEW,
  'path.open': PATH_OPEN,
  'path.observe': PATH_OBSERVE,
  'path.propose': PATH_PROPOSE,
  'path.audit': PATH_AUDIT,
  'path.handoff': PATH_HANDOFF,
  'path.close': PATH_CLOSE,
  'path.status': obj({ subject: { type: 'string', maxLength: LIMITS.subject, description: '可选：只看一个 subject；省略列出全部。' }, legacySessionId: LEGACY_SESSION }),
});

export const OP_NAMES = Object.freeze(Object.keys(OP_SCHEMAS));

export function validateOpInput(op, args) {
  const schema = OP_SCHEMAS[op];
  if (!schema) return { ok: false, errors: [`unknown op: ${op}`] };
  const errors = validateSchema(schema, args ?? {}, 'args');
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

export function opFailure(tool, op, errors) {
  const result = validationFailure(tool, errors);
  return { ...result, op };
}

export { requestId as REQUEST_ID_SCHEMA, bool as BOOL_SCHEMA, num as NUM_SCHEMA, en as ENUM_SCHEMA, str as STR_SCHEMA, arr as ARR_SCHEMA };
