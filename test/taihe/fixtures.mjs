import assert from 'node:assert/strict';
import { apply as applyWeiyang } from '../../lib/index.js';
import { apply as applyCompat } from '../../lib/taihe/index.js';

export function frameArgs(overrides = {}) {
  return {
    title: '统一插件是否真的减少工具与提示重叠',
    question: '新插件能否在不依赖旧插件的情况下保留核心能力？',
    scope: '当前桌面配置与自包含测试',
    nonGoals: ['不评估宗教修学效果'],
    stakeholders: ['使用者', '后续维护者'],
    levels: [
      { level: 'individual', effect: '减少重复工具与上下文负担' },
      { level: 'institution', effect: '统一审计与交接闸门' },
    ],
    empiricalClaims: [{ claim: '旧插件共有 53 个规范工具', status: 'tested' }],
    valuePremises: [{ value: '保留真实分歧与未测边界', basis: '避免把局部通过写成整体成功' }],
    successCriteria: ['新工具注册并通过测试', '旧自研插件停用后仍可运行'],
    falsifier: '禁用旧插件后 taihe 报缺包或工具不可用',
    stopLine: '出现无法自包含修复的依赖时停止并回退',
    owner: 'lead',
    ...overrides,
  };
}

export function evidenceArgs(caseId, overrides = {}) {
  return {
    caseId,
    claims: [{
      claim: '当前运行版本是 0.4.0-rc.2',
      kind: 'observation',
      source: 'cordis_inspect Runtime.getVersion',
      access: 'direct',
      check: 'corroborated',
    }],
    counterEvidence: ['尚未在卸载全部旧插件后的全新 profile 中运行'],
    unknowns: ['未测 UI 渲染'],
    test: '在旧插件全部停用后重新调用 taihe 与 taihe_check',
    provisional: '结构上可自包含，仍需实机隔离复核',
    stance: 'provisional',
    ...overrides,
  };
}

export function inferenceArgs(caseId, overrides = {}) {
  return {
    caseId,
    kind: 'inference',
    claim: '此声无常',
    inference: {
      subject: '此声',
      sadhya: '无常',
      hetu: '所作性',
      pakshadharmata: true,
      pakshaBasis: '声由因缘造作',
      vyapti: '凡所作皆无常',
      vyaptiBasis: '瓶等所作见无常；尚无已知反例',
      examples: [{ case: '瓶', hasHetu: true, hasSadhya: true }],
    },
    ...overrides,
  };
}

export function councilArgs(caseId, overrides = {}) {
  return {
    caseId,
    question: '是否用统一插件替换九个默认系统？',
    commonGround: '工具与提示存在重复，且需要保留审计/交接闸门',
    perspectives: [
      { lens: '统一', claim: '合并为两个入口', reason: '减少工具与提示量', interest: '上下文效率' },
      { lens: '多样', claim: '保留专业子插件', reason: '领域判据不可泛化', interest: '专业深度' },
    ],
    options: [
      { proposal: '统一插件 + 专业子插件可选', benefit: '核心自包含', cost: '需迁移旧名', evidence: '工具清单对照' },
      { proposal: '继续叠加独立插件', benefit: '无需迁移', cost: '上下文与维护负担持续增长', evidence: '当前 104 个工具' },
    ],
    affected: [
      { who: '使用者', standing: 'present', benefits: '工具更少', costs: '需适应新 op', risk: '学习成本', power: 'less' },
      { who: '未来维护者', standing: 'unrepresented', benefits: '单一存储与测试面', costs: '需维护统一引擎', risk: '回归范围大', power: 'unknown' },
    ],
    unheard: ['尚未使用该预设的普通问答用户'],
    dissent: [
      { concern: '统一工具可能隐藏领域细节', lens: '多样', status: 'addressed', response: '保留 meta 与可选子插件' },
      { concern: '旧会话仍在用旧修订', lens: '多样', status: 'unresolved', response: '需文档说明新会话验证' },
    ],
    synthesis: '以统一插件作为默认层，同时如实保留专业子插件的边界与未决风险。',
    status: 'provisional',
    nextStep: '实现后用全新会话验证',
    reviewTrigger: '安装或禁用旧插件后',
    ...overrides,
  };
}

export function clarifyArgs(caseId, overrides = {}) {
  return {
    caseId,
    term: '证据充分',
    stakes: '是否允许据此发布结论，决定谁承担错误发布的风险',
    senses: [
      {
        label: '来源可回查',
        mark: '至少一条直接来源可定位，且没有已知矛盾',
        example: '直接查阅原始实验记录并复核原始数据',
        boundary: '两条二手报道相互转抄，不算两条独立来源',
      },
      {
        label: '可据以行动的高置信',
        mark: '来源可回查、主张经独立复核，且失败代价可承受',
        example: '独立复现、预注册判据且适用范围明确',
        boundary: '来源可回查但只做过一次未复现试验，不足以据此发布',
      },
    ],
    outcome: 'adopt',
    chosen: '来源可回查',
    justification: '本案例只讨论是否达到可复核门槛，不宣称高置信',
    cost: '采用较窄工作义可能让“已复现”的强主张读者误以为被降格；需在文中说明分层。',
    reopenIf: '若发布场景涉及高风险决策，则改用“可据以行动的高置信”作为工作义。',
    ...overrides,
  };
}

export function incidentArgs(caseId, overrides = {}) {
  return {
    caseId,
    kind: 'near_miss',
    event: '发布前演练中，一条过期缓存被读到，页面短暂显示旧状态',
    impact: '未观察到外部影响；演练环境内两名操作者看到了旧状态',
    detection: '操作者在核对版本号时发现，随后自动测试也捕获到不一致',
    containment: '暂停发布，清空演练缓存并保留日志',
    contributingFactors: [
      { factor: '缓存失效与发布切换之间没有显式版本屏障', evidence: '演练日志显示旧版本在切换窗口仍被读取' },
      { factor: '操作者依靠人工核对版本，缺少自动提示', evidence: '演练记录中由操作者先发现，测试后到' },
    ],
    correctiveActions: [
      {
        action: '在发布脚本加入版本屏障，并在页面顶部显示当前构建号',
        owner: 'lead',
        due: '下一次演练前',
        verification: '旧缓存存在时演练应拒绝启动，页面构建号与发布记录一致',
        verificationEvidence: '新演练日志与构建号截图已附在迭代记录',
      },
    ],
    whatWorked: '操作者核对版本号，以及演练环境的隔离，避免了把问题带入真实发布。',
    status: 'closed-reported',
    evidence: ['演练日志 2026-12-31', '构建号截图', '操作者复盘记录'],
    nextStep: '下一次发布演练复测版本屏障，观察是否再出现旧状态',
    reopenIf: '若旧版本状态再次出现在交接或发布窗口，重开并检查版本屏障是否被绕过。',
    ...overrides,
  };
}

export function archiveArgs(caseId, overrides = {}) {
  return {
    caseId,
    kind: 'cipher',
    title: '示例密文页（档案验收样例）',
    repository: '示例馆藏',
    locator: 'MS 1, f. 2r',
    access: 'direct-image',
    layers: [
      { layer: 'object', state: 'surrogate', note: '只查看高清数字影像，未查看原件' },
      { layer: 'custody', state: 'partial', note: '馆藏目录只记录 19 世纪入藏，之前来源缺失' },
      { layer: 'transcription', state: 'partial', note: '已转录前两行，第三行尚未复核' },
      { layer: 'translation', state: 'missing', note: '没有独立翻译' },
      { layer: 'decipherment', state: 'reported', note: '有人声称是单表替换，但未公开完整映射' },
      { layer: 'interpretation', state: 'contested', note: '有账簿说与宗教仪式文本说，均未检验' },
    ],
    claim: '候选解释：这是一页宗教仪式文本而非账簿；尚未验证。',
    rivalExplanations: ['现代伪造或后人补写', '符号转写错误导致误读', '普通账簿而非密文'],
    tests: [
      {
        test: '由未参与初读的古文字学者根据原始高清影像独立复核转写',
        ifClaim: '转写可复现且词形符合仪式文本惯例',
        ifRival: '转写不可复现或词形不符合仪式文本惯例',
      },
      {
        test: '对载体做独立材料测年',
        ifClaim: '年代与声称时期相容',
        ifRival: '年代明显晚于声称时期',
      },
    ],
    useLimit: '仅作研究线索，暂不作证据，不用于年代、作者或历史结论。',
    references: ['示例馆藏目录条目（测试用）', '独立复核任务清单'],
    reopenIf: '若获得高清原件影像、独立转写或材料测年结果，重开本记录。',
    ...overrides,
  };
}

export function designArgs(caseId, overrides = {}) {
  return {
    caseId,
    kind: 'tool',
    title: '示例低技术水泵（测试样例）',
    problem: '无电网地区如何提升小规模灌溉并便于维修？',
    context: '合成测试场景：干旱地区小农；非真实项目',
    scale: '家庭到小村落；未验证更大规模',
    status: 'prototype',
    constraints: ['无稳定电网', '本地只能获得常见金属件', '雨季道路中断导致备件延迟'],
    resources: ['人力/畜力', '本地钢材与橡胶件', '外部制造的少量标准轴承'],
    skills: ['本地铁匠可焊接与车削', '村级维修员可更换密封件', '需要一次外部培训'],
    maintenance: '每季检查密封与轴承；备件为本地可加工垫片与外部标准轴承；由村级维修员负责并记录失效。',
    maintenancePlan: {
      owner: '村级维修员与社区水务小组',
      spares: ['本地橡胶密封垫', '外部标准轴承', '润滑脂'],
      interval: '每季检查；雨季前与每次异常停机后检查',
      detection: '使用者按流量下降、异响或渗漏报告；维修员记录更换与停机',
    },
    failureModes: ['密封磨损导致吸程下降', '零件公差不足导致效率下降', '维护者离开后无人接手'],
    tests: [
      { test: '在测试台连续运行 50 小时', result: '输出下降约 10%，密封处渗漏', evidence: '合成试验记录 A-1' },
      { test: '由本地铁匠独立复制一件密封件', result: '可复制但尺寸偏差较大', evidence: '合成试验记录 A-2' },
    ],
    conditions: ['备件可在一个月内到达或本地制造', '至少两名村民接受维修培训', '维护记录由使用者共同保存'],
    rivals: ['电动水泵加光伏板与电池', '传统人力灌溉', '较大规模的集中供水系统'],
    salvage: '即使采用电动泵，本地维修技能和标准化密封件仍有价值；测试台方法可复用。',
    useLimit: '仅作合成设计验收；不能外推到真实社区或大规模推广。',
    references: ['合成测试说明'],
    reopenIf: '若有独立效率测试、成本数据、长期维护记录或采用数据，重开本记录。',
    ...overrides,
  };
}

export function bioArgs(overrides = {}) {
  return {
    source: {
      organism: '普通翠鸟（Alcedo atthis；合成验收样例）',
      level: 'organism',
      feature: '楔形喙与入水姿态',
      evidenceStatus: 'literature',
      references: ['合成生物来源说明 B-1'],
    },
    function: '从空气进入水中时减少冲击与扰动（合成验收描述，非独立生物测量）',
    mapping: [
      { from: '喙的楔形轮廓', to: '受电弓导流罩渐缩截面', relation: 'form' },
      { from: '入水姿态/轨迹', to: '通过隧道口的气流攻角', relation: 'process' },
    ],
    mismatch: ['空气-水两相与空气-隧道压力波不同', '鸟体与列车在尺寸、速度、材料上差异大'],
    attribution: {
      status: 'cannot-distinguish',
      note: '合成验收设定：未做非仿生基线对照，仅记录工程性能，不归因于仿生。',
    },
    claim: '合成声称：可能降低隧道口气压波噪声；不是实测结论',
    ...overrides,
  };
}

export function selfReflectArgs(caseId, overrides = {}) {
  return {
    caseId,
    kind: 'self',
    act: '把“统一”当成自动更好',
    claim: '工具少就等于效果更好',
    interest: '希望交付看起来更完整',
    excuse: '至少功能都覆盖了',
    power: '作为实现者掌握叙事与工具调用权',
    costBearers: ['后续维护者', '依赖旧工具名的使用者'],
    counterEvidence: '旧工具名与专门校验被移除可能带来迁移成本',
    affected: ['使用者', '维护者'],
    ifUnobserved: '可能会省略迁移文档与实测',
    relinquish: '放弃“工具少即更好”的结论',
    safeguards: ['明确未测边界', '保留旧包与数据以便回退'],
    falsifier: '禁用旧插件后关键流程无法运行',
    assessment: 'strained',
    correction: '加隔离运行测试并如实说明迁移缺口',
    ...overrides,
  };
}

export function exceptionArgs(caseId, overrides = {}) {
  return {
    caseId,
    kind: 'exception',
    norm: '必须先跑测试再安装',
    exception: '为验证安装链路先做可回退的本地安装，再立即跑完整测试',
    options: [
      { action: '先安装再测试，保留可一键停用', follows: 'exception', risk: '可能把失败插件暴露给当前 profile' },
      { action: '先完成测试再安装', follows: 'norm', risk: '延迟发现真实组合错误' },
    ],
    chosen: '先安装再测试，保留可一键停用',
    justification: '安装可回退且真实组合错误只有安装后才暴露',
    falsifier: '安装导致 Host 无法重载或旧会话不可用',
    returnToNorm: '测试全部通过或立即停用恢复后回到先测后装',
    reviewPlan: '安装后 30 秒内检查 list_plugins 并跑完整测试',
    affected: ['当前 profile 使用者'],
    consulted: ['plugin_manager 返回结果'],
    ...overrides,
  };
}

export function repairArgs(caseId, overrides = {}) {
  return {
    caseId,
    kind: 'repair',
    earlier: '声称旧插件全部被禁用',
    trigger: 'list_plugins 显示仍有旧 Host 行 active',
    error: '把 bundle 级停用误写成行级停用',
    harm: '文档误导维护者；暂无直接数据损失',
    correction: '按实际行状态重写说明并补隔离检查',
    repairStatus: 'in-progress',
    repair: '重新核对每一行 enabled/fiberPhase 后再发布',
    nextTest: '复核者运行 list_plugins 对照兼容性矩阵',
    ...overrides,
  };
}

export function planArgs(caseId, overrides = {}) {
  return {
    caseId,
    judgment: '统一入口可减少重复工具',
    action: '安装 taihe 并在新会话跑完整测试',
    owner: 'lead',
    due: '本轮结束前',
    verification: '工具调用、测试退出码与隔离运行记录',
    fruitCriteria: ['taihe 与 taihe_check 可见', '禁用旧插件后关键流程无错误'],
    falsifier: '任一关键流程报缺包',
    stopLine: '发现缺依赖且无法自包含修复时停止',
    reviewAt: '安装后立即',
    ...overrides,
  };
}

export function reviewArgs(caseId, planId, overrides = {}) {
  return {
    caseId,
    reviewOf: planId,
    outcome: 'observed',
    criterionResults: [
      { criterion: 'taihe 与 taihe_check 可见', met: true, basis: 'Tool.listTools 与真实调用' },
      { criterion: '禁用旧插件后关键流程无错误', met: true, basis: '隔离测试退出码 0' },
    ],
    evidence: ['test/registration-smoke.mjs', 'plugin_manager 结果'],
    followUp: '继续观察新会话',
    ...overrides,
  };
}

export function pathOpenArgs(overrides = {}) {
  return {
    subject: 'delivery',
    title: '让太和独立可运行',
    purpose: '验证新插件不依赖旧自研插件',
    scope: ['tools', 'preset', 'tests'],
    nonGoals: ['不评估修行效果'],
    successCriteria: ['工具全部注册', '旧插件停用后调用成功'],
    stopLine: '出现无法自包含修复的依赖时停止',
    owner: 'lead',
    ...overrides,
  };
}

export function pathProposeArgs(overrides = {}) {
  return {
    subject: 'delivery',
    artifact: 'dsh-taihe/preset',
    diagnosis: '旧默认系统相互重叠',
    proposal: '以两个入口代替 53 个旧工具',
    falsifier: '禁用旧插件后关键流程失败',
    rollback: '停用 taihe 并恢复旧 bundle',
    owner: 'lead',
    stopLine: '安装后 30 秒内检查或回退',
    approval: 'approved by owner in task request',
    evidence: ['旧插件清单与工具数'],
    appliedEvidence: ['plugin_manager 已安装 dsh-taihe'],
    ...overrides,
  };
}

export function deliveryAuditChecks(ids, statusById = {}) {
  return ids.map((id) => {
    const status = statusById[id] || 'clear';
    const base = { id, status };
    if (status === 'clear') return { ...base, basis: `已检查 ${id}` };
    if (status === 'found') return { ...base, basis: `发现 ${id} 未解问题`, finding: `${id} 有缺陷`, fix: `修复 ${id}` };
    return base;
  });
}

export function auditArgs(overrides = {}) {
  const ids = ['evidence', 'counterexample', 'cost', 'safety', 'handoff'];
  return {
    subject: 'delivery',
    artifact: 'dsh-taihe/preset',
    protocol: 'delivery',
    checks: deliveryAuditChecks(ids),
    auditor: 'fresh',
    reviewer: 'fresh-verifier',
    author: 'lead',
    ...overrides,
  };
}

export function makeHarness(extra = {}) {
  const registered = [];
  const sections = [];
  const ctx = {
    ...extra,
    tools: {
      register(definition) {
        registered.push(definition);
        return () => {
          const index = registered.indexOf(definition);
          if (index >= 0) registered.splice(index, 1);
        };
      },
    },
    systemPrompt: {
      section(section) {
        sections.push(section);
        return () => {
          const index = sections.indexOf(section);
          if (index >= 0) sections.splice(index, 1);
        };
      },
    },
  };
  const disposeCompat = applyCompat(ctx, {});
  const disposeWeiyang = applyWeiyang(ctx, {});
  const dispose = () => {
    if (typeof disposeWeiyang === 'function') disposeWeiyang();
    if (typeof disposeCompat === 'function') disposeCompat();
  };
  const tool = (name) => {
    const found = registered.find((definition) => definition.name === name);
    assert.ok(found, `tool not registered: ${name}`);
    return found;
  };
  const callRaw = async (name, args, exec) => tool(name).execute(args, exec);
  const call = async (name, args, exec) => {
    const result = await callRaw(name, args, exec);
    return result;
  };
  return { registered, sections, dispose, tool, ctx, call, callRaw };
}

export function makeWorkspace() {
  return import('node:fs').then(({ mkdtempSync }) => import('node:os').then(({ tmpdir }) => import('node:path').then(({ join }) => mkdtempSync(join(tmpdir(), 'dsh-taihe-test-')))));
}

export function execFor(cwd, sessionId = 'session-test') {
  return { agent: { id: sessionId, session: { id: sessionId, header: { cwd } } } };
}
