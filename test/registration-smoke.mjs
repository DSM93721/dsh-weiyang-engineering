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
assert.deepEqual(registered.map((entry) => entry.name).sort(), ['weiyang', 'weiyang_check', 'weiyang_gist', 'weiyang_method', 'weiyang_verify']);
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
const verify = registered.find((entry) => entry.name === 'weiyang_verify');
const verifyExample = await verify.execute({ op: 'example' }, {});
assert.equal(verifyExample.ok, true);
const verifyRun = await verify.execute({ op: 'run', plan: verifyExample.plan }, {});
assert.equal(verifyRun.ok, true);
assert.equal(verifyRun.status, 'passed');
assert.equal(verifyRun.report.summary.checks.passed, 4);
const method = registered.find((entry) => entry.name === 'weiyang_method');
const methodMap = await method.execute({ op: 'map' }, {});
assert.equal(methodMap.ok, true);
assert.match(methodMap.text, /工程哲学方法台/);
const methodBrief = await method.execute({ op: 'brief', situation: '需要设计一个可证伪的小实验', stage: 'probe' }, {});
assert.equal(methodBrief.ok, true);
assert.match(methodBrief.text, /方法原语/);
const noSession = await registered.find((entry) => entry.name === 'weiyang').execute({ op: 'status', args: {} }, {});
assert.equal(noSession.ok, false);
assert.equal(noSession.error, 'WEIYANG_NO_WORKSPACE');
dispose();
assert.equal(registered.length, 0);
dispose();
console.log('registration-smoke PASS: 5 tools, map/check/verify/method behavior, clean disposal');
