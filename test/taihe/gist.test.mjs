import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { compressGist, extractGistTerms, splitGistUnits } from '../../lib/taihe/gist.js';

const units = [
  '会议纪要：本次差旅报销按季度统一办理。',
  '餐费可以报销，但必须附发票。',
  '除紧急出差外，单次住宿费不得超过 800 元。',
  '谢谢。',
  '如果遇到系统故障，请先保存截图，再联系财务。',
  '仅供参考。',
];
const text = units.join('\n');
const question = '紧急出差时住宿费能否超过 800 元，需要保留哪些例外和金额限制？';

test('gist keeps query-relevant rules, exceptions and quantities as verbatim source units', () => {
  const result = compressGist({ text, question, budget: 150 });
  assert.equal(result.ok, true);
  assert.equal(result.complete, true);
  assert.equal(result.gist.length <= 150, true);
  assert.ok(result.kept.length > 0);
  for (const entry of result.kept) {
    assert.equal(text.includes(entry.text), true);
    assert.equal(result.gist.includes(entry.text), true);
    assert.ok(entry.reasons.length > 0);
    if (entry.critical) assert.match(entry.reasons.join(','), /rule|exception|condition|quantity|negation|uncertainty/);
  }
  assert.match(result.gist, /不得超过 800 元/);
  assert.match(result.gist, /必须附发票/);
  assert.equal(result.gist.includes('谢谢。'), false);
  assert.equal(result.gist.includes('仅供参考。'), false);
  assert.equal(result.metrics.gistChars, result.gist.length);
  assert.equal(result.metrics.keptCount, result.kept.length);
  assert.equal(result.sourceHash, createHash('sha256').update(text, 'utf8').digest('hex'));
  assert.match(result.text, /【得言取意】/);
  assert.match(result.text, /不是 transformer 注意力/);
});

test('gist refuses to claim completeness when the budget drops a critical unit', () => {
  const result = compressGist({ text, question, budget: 45 });
  assert.equal(result.ok, true);
  assert.equal(result.complete, false);
  assert.ok(result.gist.length <= 45);
  assert.ok(result.droppedCritical.length > 0);
  assert.ok(result.warnings.some((warning) => /不能当作完整摘要/.test(warning)));
  for (const entry of result.droppedCritical) {
    assert.equal(text.includes(entry.text), true);
    assert.equal(result.gist.includes(entry.text), false);
    assert.match(entry.reasons.join(','), /rule|exception|condition|quantity|negation|uncertainty/);
  }
  assert.match(result.text, /完整性：不完整/);
});

test('gist with no fitting unit returns an explicit empty, incomplete result', () => {
  const long = '这是一段超过预算很多而且没有句号的长句，用来验证系统不会偷偷截断后假装它保留了原意';
  const result = compressGist({ text: long, question: '想保留什么？', budget: 40 });
  assert.equal(result.ok, true);
  assert.equal(result.complete, false);
  assert.equal(result.gist, '');
  assert.equal(result.kept.length, 0);
  assert.ok(result.warnings.some((warning) => /没有.*完整原句/.test(warning)));
});

test('same source and budget follow different questions', () => {
  const source = '住宿安排由行政组负责，入住酒店在总部附近。\n交通出行安排由行政组统一订票，优先乘坐高铁。';
  const stay = compressGist({ text: source, question: '住宿怎么安排？', budget: 40 });
  const travel = compressGist({ text: source, question: '交通怎么安排？', budget: 40 });
  assert.equal(stay.ok, true);
  assert.equal(travel.ok, true);
  assert.equal(stay.complete, true);
  assert.equal(travel.complete, true);
  assert.match(stay.gist, /住宿安排/);
  assert.match(travel.gist, /交通出行安排/);
  assert.notEqual(stay.gist, travel.gist);
});

test('gist helpers split sentences and extract query terms deterministically', () => {
  assert.deepEqual(splitGistUnits('第一句。第二句！\nThird sentence. Fourth one!'), ['第一句。', '第二句！', 'Third sentence.', 'Fourth one!']);
  const terms = extractGistTerms('紧急出差住宿费？ urgent travel cost');
  assert.ok(terms.includes('紧急'));
  assert.ok(terms.includes('urgent'));
  const again = compressGist({ text, question, budget: 150 });
  assert.deepEqual(again, compressGist({ text, question, budget: 150 }));
});

test('gist rejects malformed input without falling back to silent truncation', () => {
  for (const bad of [
    null,
    [],
    { text: '', question },
    { text, question: '' },
    { text, question, budget: 39 },
    { text, question, budget: 4001 },
    { text, question, budget: 45.5 },
    { text, question, extra: true },
  ]) {
    const result = compressGist(bad);
    assert.equal(result.ok, false);
    assert.equal(result.error, 'WEIYANG_GIST_INVALID_INPUT');
    assert.equal(result.gist, '');
  }
});
