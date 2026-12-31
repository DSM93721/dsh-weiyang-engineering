// Lightweight registration smoke for the self-contained Taihe-compatible layer.
import assert from 'node:assert/strict';
import { apply, inject, name, sessionFileStem } from '../../lib/taihe/index.js';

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
assert.equal(name, 'tool-weiyang-taihe');
assert.deepEqual([...inject].sort(), ['tools', 'workingDirectory']);
assert.equal(registered.length, 1);
assert.equal(registered[0].name, 'weiyang_taihe');
assert.equal(registered[0].host, 'bound');
assert.equal(registered[0].parameters.type, 'object');
assert.equal(registered[0].parameters.additionalProperties, false);
assert.equal(registered[0].parameters.properties.op.enum.length, 20);
assert.equal(registered[0].output.schema.type, 'object');
assert.equal(registered[0].output.schema.properties.text.type, 'string');
assert.equal(typeof registered[0].execute, 'function');
assert.equal(typeof registered[0].output.render, 'function');
assert.ok(sessionFileStem('session-abc').includes('session-abc'));
assert.equal(sessionFileStem('同一个').length > 20, true);

const map = await registered[0].execute({ op: 'map' }, {});
assert.equal(map.ok, true);
assert.match(map.text, /太和兼容台账/);
assert.match(map.text, /weiyang_check/);
const statusNoSession = await registered[0].execute({ op: 'status', args: {} }, {});
assert.equal(statusNoSession.ok, false);
assert.equal(statusNoSession.error, 'TAIHE_NO_SESSION');

dispose();
assert.equal(registered.length, 0);
dispose();
console.log('Taihe-compat registration-smoke PASS: 1 tool, 20 ops, map/status/no-session behavior');
