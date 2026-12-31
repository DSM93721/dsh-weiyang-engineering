import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIT_FIELDS,
  METHODS,
  METHOD_HABITS_TEXT,
  METHOD_STAGES,
  executeMethod,
  getMethod,
  methodMapView,
} from '../../lib/method/index.js';

test('method catalog is complete, unique, and mapped', () => {
  assert.equal(METHODS.length, 26);
  assert.equal(new Set(METHODS.map((method) => method.id)).size, METHODS.length);
  assert.equal(new Set(METHODS.map((method) => method.label)).size, METHODS.length);
  for (const method of METHODS) {
    for (const field of ['id', 'label', 'era', 'family', 'source', 'station', 'value', 'operation', 'guard', 'next']) {
      assert.equal(typeof method[field], 'string', `${method.id}.${field}`);
      assert.ok(method[field].length > 0, `${method.id}.${field} is non-empty`);
    }
    assert.ok(method.questions.length >= 3, `${method.id} questions`);
    assert.ok(method.moves.length >= 3, `${method.id} moves`);
    assert.ok(method.auditFields.every((field) => AUDIT_FIELDS.some((item) => item.key === field)), `${method.id} audit fields`);
    assert.ok(method.automation.length >= 2, `${method.id} automation`);
    assert.ok(method.stages.every((stage) => METHOD_STAGES.some((item) => item.id === stage)), `${method.id} stages`);
  }
  const view = methodMapView();
  assert.equal(view.methods.length, 26);
  assert.equal(view.families.length, 7);
  assert.equal(view.auditFields.length, 10);
  assert.equal(view.habits, METHOD_HABITS_TEXT);
  assert.match(view.habits, /方法习惯/);
  assert.match(view.habits, /不是流程约束/);
  assert.match(view.habits, /可自由取舍/);
  assert.match(view.habits, /不限制推理路径/);
  assert.doesNotMatch(view.habits, /必须|禁止|强制调用|tool_choice/);
  for (const id of [
    'dual-implementation-recompute',
    'bit-layout-audit',
    'unfiltered-enumeration',
    'finite-vs-asymptotic',
    'scope-implication-audit',
    'review-correction-loop',
  ]) assert.ok(view.habits.includes(id), id);
  const map = executeMethod({ op: 'map' });
  assert.equal(map.ok, true);
  assert.match(map.text, /【静态方法习惯】/);
  assert.ok(map.text.includes(METHOD_HABITS_TEXT));
});

test('practice-derived cards are selectable and keep the evidence boundary', () => {
  const ids = [
    'dual-implementation-recompute',
    'bit-layout-audit',
    'unfiltered-enumeration',
    'finite-vs-asymptotic',
    'scope-implication-audit',
    'review-correction-loop',
  ];
  for (const id of ids) assert.ok(getMethod(id), id);
  const brief = executeMethod({
    op: 'brief',
    situation: '数值脚本复核发现位掩码与枚举过滤错误，需要独立复算',
    stage: 'audit',
  });
  assert.equal(brief.ok, true);
  assert.ok(brief.brief.selected.some((id) => ids.includes(id)));
  assert.match(brief.text, /不验证事实/);
});

test('select uses situation keywords and stage, with explicit overrides', () => {
  const picked = executeMethod({
    op: 'select',
    situation: '实验出现反常结果，需要提出假说、可证伪预测和最小探针',
    stage: 'probe',
  });
  assert.equal(picked.ok, true);
  assert.equal(picked.selection.source, 'keywords');
  assert.ok(picked.selection.selected.some((item) => item.id === 'peirce-popper-kuhn'));
  assert.ok(picked.selection.selected.every((item) => item.why.includes('stage') || item.why.includes('keywords')));
  const explicit = executeMethod({
    op: 'select',
    situation: 'anything',
    methods: ['popper', 'simon', '不存在的卡'],
  });
  assert.equal(explicit.ok, false);
  assert.equal(explicit.error, 'WEIYANG_METHOD_UNKNOWN_ID');
  const aliases = executeMethod({
    op: 'select',
    situation: 'anything',
    methods: ['popper', 'simon'],
  });
  assert.equal(aliases.ok, true);
  assert.equal(aliases.selection.source, 'requested');
  assert.deepEqual(aliases.selection.selected.map((item) => item.id), ['peirce-popper-kuhn', 'simon-bounded-design']);
});

test('brief returns short actionable language and automation links', () => {
  const result = executeMethod({
    op: 'brief',
    situation: '需要审查一个工程方案，先找最强反方、故障模式和维护责任',
    stage: 'audit',
    limit: 3,
  });
  assert.equal(result.ok, true);
  assert.equal(result.brief.selected.length, 3);
  assert.match(result.text, /【一句话】/);
  assert.match(result.text, /【方法原语】/);
  assert.match(result.text, /【先问】/);
  assert.match(result.text, /【下一步】/);
  assert.equal(result.brief.primitives.length, 3);
  assert.ok(result.brief.questions.length > 0);
  assert.ok(result.brief.automation.some((item) => item.includes('weiyang')));
  assert.ok(result.text.length < 5000);
  assert.match(result.brief.note, /不验证事实/);
});

test('audit checks structural fields only and reports gaps', () => {
  const partial = executeMethod({
    op: 'audit',
    claim: '把小模型实验当作一般下界',
    methods: ['peirce-popper-kuhn'],
    baseline: '已有更好方法',
  });
  assert.equal(partial.ok, true);
  assert.equal(partial.audit.status, 'needs-work');
  assert.equal(partial.audit.ready, false);
  assert.deepEqual(partial.audit.requiredFields, ['baseline', 'evidence', 'falsifier', 'unknowns']);
  assert.deepEqual(partial.audit.presentFields, ['baseline']);
  assert.deepEqual(partial.audit.missingFields, ['evidence', 'falsifier', 'unknowns']);
  assert.match(partial.text, /结构审计/);
  const complete = executeMethod({
    op: 'audit',
    claim: '把小模型实验当作一般下界',
    methods: ['peirce-popper-kuhn'],
    baseline: '已有更好方法',
    evidence: '有限枚举与反例',
    falsifier: '更大模型出现反例',
    unknowns: ['渐近行为'],
  });
  assert.equal(complete.audit.status, 'ready');
  assert.equal(complete.audit.missingFields.length, 0);
  assert.match(complete.text, /不判断内容真实性/);
});

test('explain returns one station and aliases resolve', () => {
  const result = executeMethod({ op: 'explain', id: 'popper' });
  assert.equal(result.ok, true);
  assert.equal(result.card.id, 'peirce-popper-kuhn');
  assert.match(result.text, /波普尔/);
  assert.match(result.text, /可证伪|证伪/);
  assert.equal(getMethod('safety').id, 'safety-learning');
  assert.equal(getMethod('rawls').id, 'social-epistemology');
  assert.equal(getMethod('not-a-method'), null);
  const missing = executeMethod({ op: 'explain', id: 'not-a-method' });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'WEIYANG_METHOD_UNKNOWN_ID');
});

test('invalid method inputs fail clearly', () => {
  assert.equal(executeMethod({ op: 'brief' }).ok, false);
  assert.equal(executeMethod({ op: 'audit' }).ok, false);
  assert.equal(executeMethod({ op: 'select', situation: 'x', limit: 0 }).ok, false);
  assert.equal(executeMethod({ op: 'brief', situation: 'x', extra: true }).ok, false);
  assert.equal(executeMethod({ op: 'map', situation: 7 }).ok, false);
  assert.equal(executeMethod({ op: 'explain', id: 'popper', extra: 1 }).ok, false);
});
