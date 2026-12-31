import assert from 'node:assert/strict';
import test from 'node:test';
import { makePnpHarness } from './fixtures.mjs';

test('pnp_circuit separates NAND formula size from NAND DAG size on XOR', async () => {
  const harness = makePnpHarness();
  const formula = await harness.call('pnp_circuit', {
    action: 'synth', n: 2, truthTable: '0110', maxGates: 20,
  }, {});
  assert.equal(formula.ok, true, formula.text);
  assert.equal(formula.found, true);
  assert.equal(formula.minNandFormulaGates, 5);
  assert.equal(formula.formula.op, 'nand');
  assert.match(formula.model, /formula\/tree model/);

  const tooSmall = await harness.call('pnp_circuit', {
    action: 'synth', n: 2, truthTable: '0110', maxGates: 4,
  }, {});
  assert.equal(tooSmall.ok, true);
  assert.equal(tooSmall.found, false);
  assert.equal(tooSmall.minNandFormulaGates, null);
  assert.equal(tooSmall.formula, null);

  const dag = await harness.call('pnp_circuit', { action: 'dag', n: 2, truthTable: '0110' }, {});
  assert.equal(dag.ok, true, dag.text);
  assert.equal(dag.found, true);
  assert.equal(dag.minDagGates, 4);
  assert.equal(dag.gates.length, 4);
  assert.match(dag.model, /DAG circuit model/);
});

test('pnp_circuit computes ANF for up to 8 variables and small permanent/determinant', async () => {
  const harness = makePnpHarness();
  const xor = await harness.call('pnp_circuit', { action: 'anf', n: 2, truthTable: '0110' }, {});
  assert.equal(xor.ok, true, xor.text);
  assert.equal(xor.algebraicDegree, 1);
  assert.equal(xor.coefficientCount, 2);
  assert.equal(xor.weight, 2);

  const and8 = await harness.call('pnp_circuit', {
    action: 'anf', n: 8, truthTable: `${'0'.repeat(255)}1`,
  }, {});
  assert.equal(and8.ok, true, and8.text);
  assert.equal(and8.truthTable.length, 256);
  assert.equal(and8.weight, 1);
  assert.equal(and8.algebraicDegree, 8);
  assert.equal(and8.coefficientCount, 1);
  assert.equal(and8.anf, 'x1x2x3x4x5x6x7x8');

  const matrix = await harness.call('pnp_circuit', {
    action: 'permanent', matrix: [[1, 1], [1, 0]],
  }, {});
  assert.equal(matrix.ok, true, matrix.text);
  assert.equal(matrix.size, 2);
  assert.equal(matrix.permanent, 1);
  assert.equal(matrix.determinant, -1);
  const identity = await harness.call('pnp_circuit', {
    action: 'permanent', matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  }, {});
  assert.equal(identity.permanent, 1);
  assert.equal(identity.determinant, 1);
});

test('pnp_circuit stats, examples and help are bounded and well labelled', async () => {
  const harness = makePnpHarness();
  const help = await harness.call('pnp_circuit', { action: 'help' }, {});
  assert.equal(help.ok, true);
  assert.match(help.circuitModel, /different models/);
  const examples = await harness.call('pnp_circuit', { action: 'examples' }, {});
  assert.equal(examples.ok, true);
  assert.equal(examples.examples.length, 5);
  const stats = await harness.call('pnp_circuit', { action: 'stats' }, {});
  assert.equal(stats.ok, true, stats.text);
  assert.deepEqual(stats.results.map((entry) => entry.totalFunctions), [4, 16, 256]);
  assert.deepEqual(stats.results.map((entry) => entry.n), [1, 2, 3]);
  assert.match(stats.model, /formula\/tree/);
});

test('pnp_circuit rejects invalid shapes/ranges and unsafe integer overflow', async () => {
  const harness = makePnpHarness();
  const badBits = await harness.call('pnp_circuit', { action: 'synth', n: 2, truthTable: '01' }, {});
  assert.equal(badBits.ok, false);
  assert.match(badBits.error, /4 bits/);
  const badDagN = await harness.call('pnp_circuit', { action: 'dag', n: 3, truthTable: '01101001' }, {});
  assert.equal(badDagN.ok, false);
  assert.match(badDagN.error, /dag supports n between 1 and 2/);
  const badMatrix = await harness.call('pnp_circuit', { action: 'permanent', matrix: [[1, 0], [1]] }, {});
  assert.equal(badMatrix.ok, false);
  assert.match(badMatrix.error, /square/);
  const overflow = await harness.call('pnp_circuit', {
    action: 'permanent',
    matrix: Array.from({ length: 6 }, () => Array(6).fill(1000)),
  }, {});
  assert.equal(overflow.ok, false);
  assert.match(overflow.error, /safe integer/);
  const badShape = await harness.call('pnp_circuit', { action: 'anf', truthTable: '0110', extra: 1 }, {});
  assert.equal(badShape.ok, false);
  assert.equal(badShape.error, 'PNP_INVALID_INPUT');
});
