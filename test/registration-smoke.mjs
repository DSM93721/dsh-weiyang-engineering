// Lightweight registration smoke: no host, no model, no network.
import assert from 'node:assert/strict';
import { apply, inject, name } from '../lib/index.js';
import { OP_NAMES, CHECK_OPS } from '../lib/schema.js';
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
assert.deepEqual([...inject].sort(), ['tools', 'workingDirectory']);
assert.deepEqual(registered.map((entry) => entry.name).sort(), ['weiyang', 'weiyang_check', 'weiyang_gist']);
for (const definition of registered) {
  assert.equal(definition.host, 'bound');
  assert.equal(definition.parameters.type, 'object');
  assert.equal(definition.parameters.additionalProperties, false);
  assert.equal(definition.output.schema.properties.text.type, 'string');
  assert.equal(typeof definition.execute, 'function');
  assert.equal(typeof definition.output.render, 'function');
}
assert.equal(registered.find((entry) => entry.name === 'weiyang').parameters.properties.op.enum.length, OP_NAMES.length);
assert.equal(registered.find((entry) => entry.name === 'weiyang_check').parameters.properties.op.enum.length, CHECK_OPS.length + VERIFY_OPS.length);
const map = await registered.find((entry) => entry.name === 'weiyang').execute({ op: 'map' }, {});
assert.equal(map.ok, true);
assert.match(map.text, /未央/);
assert.match(map.text, /probe\.drop/);
const check = await registered.find((entry) => entry.name === 'weiyang_check').execute({
  op: 'bayes:update',
  args: {
    prior: { lo: 0.5, hi: 0.5 },
    likelihood: { ifTrue: { lo: 0.8, hi: 0.8 }, ifFalse: { lo: 0.2, hi: 0.2 } },
  },
}, {});
assert.equal(check.ok, true);
assert.equal(check.v.direction, 'supports');
const inherited = await registered.find((entry) => entry.name === 'weiyang_check').execute({
  op: 'math:eval',
  args: { expr: '2+2' },
}, {});
assert.equal(inherited.ok, true);
assert.equal(inherited.v.value, '4');
const noSession = await registered.find((entry) => entry.name === 'weiyang').execute({ op: 'status', args: {} }, {});
assert.equal(noSession.ok, false);
assert.equal(noSession.error, 'WEIYANG_NO_WORKSPACE');
dispose();
assert.equal(registered.length, 0);
dispose();
console.log('registration-smoke PASS: 3 tools, map/check/no-workspace behavior, clean disposal');
