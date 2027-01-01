// Lightweight registration smoke: no host, no model, no network.
import assert from 'node:assert/strict';
import { apply, inject, name } from '../lib/index.js';
import { CHECK_OPS } from '../lib/schema.js';
import { VERIFY_OPS } from '../lib/taihe/verify/index.mjs';

const registered = [];
const ctx = {
  tools: {
    register(definition) {
      registered.push(definition);
      return () => {
        const index = registered.indexOf(definition);
        if (index >= 0) registered.splice(index, 1);
      };
    },
  },
};
const dispose = apply(ctx, {});
assert.equal(name, 'tool-weiyang');
assert.deepEqual([...inject].sort(), ['tools']);
assert.deepEqual(registered.map((entry) => entry.name).sort(), ['weiyang_check', 'weiyang_watch']);
for (const definition of registered) {
  assert.equal(definition.host, 'bound');
  assert.equal(definition.parameters.type, 'object');
  assert.equal(definition.parameters.additionalProperties, false);
  assert.equal(definition.output.schema.properties.text.type, 'string');
  assert.equal(typeof definition.execute, 'function');
  assert.equal(typeof definition.output.render, 'function');
}
const check = registered.find((entry) => entry.name === 'weiyang_check');
assert.equal(check.parameters.properties.op.enum.length, CHECK_OPS.length + VERIFY_OPS.length);
const bayes = await check.execute({
  op: 'bayes:update',
  args: {
    prior: { lo: 0.5, hi: 0.5 },
    likelihood: { ifTrue: { lo: 0.8, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.2 } },
  },
}, {});
assert.equal(bayes.ok, true);
assert.equal(bayes.v.direction, 'supports');
const inherited = await check.execute({ op: 'math:eval', args: { expr: '2+2' } }, {});
assert.equal(inherited.ok, true);
assert.equal(inherited.v.value, '4');
const watch = registered.find((entry) => entry.name === 'weiyang_watch');
const watchMap = await watch.execute({ op: 'map' }, {});
assert.equal(watchMap.ok, true);
assert.match(watchMap.text, /weiyang_watch/);
const watchRender = watch.output.render({ op: 'watch' }, { ok: true, op: 'watch', text: 'reel=0f/12 showing=0f', frames: [] });
assert.equal(watchRender[0].type, 'text');
dispose();
assert.equal(registered.length, 0);
dispose();
console.log('registration-smoke PASS: 2 tools, check/watch-map behavior, clean disposal');
