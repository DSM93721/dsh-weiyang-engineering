import assert from 'node:assert/strict';
import test from 'node:test';
import { makePnpHarness } from './fixtures.mjs';

test('pnp_lfp evaluates positive Datalog reachability and membership over a finite domain', async () => {
  const harness = makePnpHarness();
  const result = await harness.call('pnp_lfp', {
    action: 'run',
    domainSize: 5,
    facts: ['E(0,1)', 'E(1,2)', 'E(2,3)', 'E(3,4)'],
    rules: ['R(x,y) :- E(x,y)', 'R(x,z) :- R(x,y), E(y,z)'],
    query: 'R(0,4)',
  }, {});
  assert.equal(result.ok, true, result.text);
  assert.equal(result.domainSize, 5);
  assert.equal(result.converged, true);
  assert.equal(result.relations.E.count, 4);
  assert.equal(result.relations.R.count, 10);
  assert.equal(result.queryResult.kind, 'membership');
  assert.equal(result.queryResult.holds, true);
  assert.match(result.note, /No negation/);

  const miss = await harness.call('pnp_lfp', {
    action: 'run',
    domainSize: 3,
    facts: ['E(0,1)', 'E(1,2)', 'E(2,0)'],
    rules: ['R(x,y) :- E(x,y)', 'R(x,z) :- R(x,y), E(y,z)'],
    query: 'R(2,0)',
  }, {});
  assert.equal(miss.ok, true, miss.text);
  assert.equal(miss.relations.R.count, 9);
  assert.equal(miss.queryResult.holds, true);
  const absent = await harness.call('pnp_lfp', {
    action: 'run',
    domainSize: 2,
    facts: ['E(0,1)'],
    rules: ['R(x,y) :- E(x,y)'],
    query: 'R(1,0)',
  }, {});
  assert.equal(absent.ok, true);
  assert.equal(absent.queryResult.holds, false);
});

test('pnp_lfp examples/help work without a workspace and invalid programs fail clearly', async () => {
  const harness = makePnpHarness();
  const help = await harness.call('pnp_lfp', { action: 'help' }, {});
  assert.equal(help.ok, true);
  assert.match(help.limits.join('\n'), /monotone LFP fragment/);
  const examples = await harness.call('pnp_lfp', { action: 'examples' }, {});
  assert.equal(examples.ok, true);
  assert.equal(examples.examples.length, 2);
  assert.match(examples.examples[0].name, /reachability/);

  const unsafe = await harness.call('pnp_lfp', {
    action: 'run', domainSize: 3, facts: ['E(0,1)'], rules: ['R(x,y) :- E(z,y)'],
  }, {});
  assert.equal(unsafe.ok, false);
  assert.match(unsafe.error, /unsafe rule/);
  const outside = await harness.call('pnp_lfp', {
    action: 'run', domainSize: 2, facts: ['E(0,2)'], rules: ['R(x,y) :- E(x,y)'],
  }, {});
  assert.equal(outside.ok, false);
  assert.match(outside.error, /outside domain/);
  const malformed = await harness.call('pnp_lfp', {
    action: 'run', domainSize: 3, facts: ['E(0,1'], rules: [],
  }, {});
  assert.equal(malformed.ok, false);
  assert.match(malformed.error, /unbalanced|invalid atom/);
  const variableQuery = await harness.call('pnp_lfp', {
    action: 'run', domainSize: 3, facts: ['E(0,1)'], rules: ['R(x,y) :- E(x,y)'], query: 'R(x,1)',
  }, {});
  assert.equal(variableQuery.ok, false);
  assert.match(variableQuery.error, /only constants/);

  const invalidShape = await harness.call('pnp_lfp', { action: 'run', unknown: 1 }, {});
  assert.equal(invalidShape.ok, false);
  assert.equal(invalidShape.error, 'PNP_INVALID_INPUT');
  const badDomain = await harness.call('pnp_lfp', { action: 'run', domainSize: 99 }, {});
  assert.equal(badDomain.ok, false);
  assert.equal(badDomain.error, 'PNP_INVALID_INPUT');
});
