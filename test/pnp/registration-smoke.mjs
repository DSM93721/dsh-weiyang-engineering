// Lightweight registration smoke for the integrated P/NP labs.
import assert from 'node:assert/strict';
import { apply, inject, name } from '../../lib/pnp/index.js';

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
assert.equal(name, 'tool-weiyang-pnp');
assert.deepEqual([...inject].sort(), ['tools', 'workingDirectory']);
assert.deepEqual(registered.map((entry) => entry.name).sort(), ['pnp_circuit', 'pnp_lab', 'pnp_lfp']);
for (const definition of registered) {
  assert.equal(definition.host, 'bound');
  assert.equal(definition.parameters.type, 'object');
  assert.equal(definition.parameters.additionalProperties, false);
  assert.equal(definition.output.schema.type, 'object');
  assert.equal(definition.output.schema.properties.text.type, 'string');
  assert.equal(typeof definition.execute, 'function');
  assert.equal(typeof definition.output.render, 'function');
}
const barrier = await registered.find((entry) => entry.name === 'pnp_lab').execute({ action: 'barrier' }, {});
assert.equal(barrier.ok, true);
assert.match(barrier.note, /not a proof/);
const lfp = await registered.find((entry) => entry.name === 'pnp_lfp').execute({
  action: 'run', domainSize: 3, facts: ['E(0,1)', 'E(1,2)'], rules: ['R(x,y) :- E(x,y)', 'R(x,z) :- R(x,y), E(y,z)'], query: 'R(0,2)',
}, {});
assert.equal(lfp.ok, true);
assert.equal(lfp.queryResult.holds, true);
const circuit = await registered.find((entry) => entry.name === 'pnp_circuit').execute({
  action: 'dag', n: 2, truthTable: '0110',
}, {});
assert.equal(circuit.ok, true);
assert.equal(circuit.minDagGates, 4);
dispose();
assert.equal(registered.length, 0);
dispose();
console.log('PNP registration-smoke PASS: 3 tools, barrier-free/no-workspace checks, clean disposal');
