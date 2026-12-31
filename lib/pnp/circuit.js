// P/NP Circuit Lab: exact small Boolean/arithmetic experiments. synth is a
// NAND formula (tree) search for n<=3; dag is a NAND circuit (shared
// subcircuits) BFS for n<=2; ANF supports n<=8; permanent/determinant support
// integer matrices up to 6x6. None of these finite experiments proves an
// asymptotic lower bound.
export const CIRCUIT_ACTIONS = ['synth', 'dag', 'anf', 'stats', 'permanent', 'examples', 'help'];

function parseTruthTable(n, text) {
  if (!Number.isInteger(n) || n < 1 || n > 8) throw new Error('n must be an integer between 1 and 8');
  const length = 1 << n;
  const bits = String(text ?? '').replace(/\s/g, '');
  if (bits.length !== length) throw new Error(`truthTable must have exactly ${length} bits for n=${n}`);
  if (!/^[01]+$/.test(bits)) throw new Error('truthTable must contain only 0 and 1');
  return { bits, length };
}

function truthTableMask(n, parsed) {
  if (n > 3) throw new Error('truth-table bit masks are only supported for n<=3');
  let mask = 0;
  for (let index = 0; index < parsed.length; index += 1) {
    if (parsed.bits[index] === '1') mask |= 1 << index;
  }
  return mask;
}

function variableMasks(n, length) {
  const masks = [];
  for (let variable = 0; variable < n; variable += 1) {
    let mask = 0;
    const shift = n - 1 - variable;
    for (let index = 0; index < length; index += 1) {
      if ((index >> shift) & 1) mask |= 1 << index;
    }
    masks.push(mask);
  }
  return masks;
}

function synthesizeNand(n, mask, maxGates) {
  const length = 1 << n;
  const total = 1 << length;
  const full = (1 << length) - 1;
  const INF = Number.POSITIVE_INFINITY;
  const cost = new Array(total).fill(INF);
  const best = new Array(total).fill(null);
  const free = (functionMask, node) => {
    if (cost[functionMask] > 0) {
      cost[functionMask] = 0;
      best[functionMask] = node;
    }
  };
  free(0, { op: 'const', value: 0 });
  free(full, { op: 'const', value: 1 });
  variableMasks(n, length).forEach((variableMask, index) => {
    free(variableMask, { op: 'input', index: index + 1 });
  });

  for (let gate = 1; gate <= maxGates; gate += 1) {
    for (let left = 0; left < total; left += 1) {
      if (cost[left] === INF) continue;
      for (let right = 0; right < total; right += 1) {
        if (cost[right] === INF) continue;
        const nextCost = cost[left] + cost[right] + 1;
        if (nextCost > maxGates) continue;
        const nextMask = (~(left & right)) & full;
        if (nextCost < cost[nextMask]) {
          cost[nextMask] = nextCost;
          best[nextMask] = { op: 'nand', left, right };
        }
      }
    }
  }

  function build(functionMask, seen = new Set()) {
    const node = best[functionMask];
    if (node === null) return { op: 'unknown' };
    if (node.op === 'const') return { op: 'const', value: node.value };
    if (node.op === 'input') return { op: 'input', index: node.index };
    if (seen.has(functionMask)) throw new Error('cycle while reconstructing circuit');
    seen.add(functionMask);
    const result = {
      op: 'nand',
      left: build(node.left, seen),
      right: build(node.right, seen),
    };
    seen.delete(functionMask);
    return result;
  }

  return {
    found: cost[mask] !== INF,
    cost: cost[mask],
    circuit: cost[mask] === INF ? null : build(mask),
  };
}

function synthesisStats(n, maxGates) {
  const length = 1 << n;
  const total = 1 << length;
  const full = (1 << length) - 1;
  const INF = Number.POSITIVE_INFINITY;
  const cost = new Array(total).fill(INF);
  const free = (mask) => { cost[mask] = 0; };
  free(0);
  free(full);
  for (const mask of variableMasks(n, length)) free(mask);
  for (let gate = 1; gate <= maxGates; gate += 1) {
    for (let left = 0; left < total; left += 1) {
      if (cost[left] === INF) continue;
      for (let right = 0; right < total; right += 1) {
        if (cost[right] === INF) continue;
        const nextCost = cost[left] + cost[right] + 1;
        if (nextCost > maxGates) continue;
        const nextMask = (~(left & right)) & full;
        if (nextCost < cost[nextMask]) cost[nextMask] = nextCost;
      }
    }
  }
  const distribution = {};
  let unrepresented = 0;
  for (const value of cost) {
    if (value === INF) unrepresented += 1;
    else distribution[String(value)] = (distribution[String(value)] ?? 0) + 1;
  }
  return { n, totalFunctions: total, maxGates, distribution, unrepresented };
}

function dagSynthesis(n, targetMask) {
  if (n < 1 || n > 2) throw new Error('dag supports n between 1 and 2');
  const length = 1 << n;
  const totalFunctions = 1 << length;
  const full = (1 << length) - 1;
  const freeFunctions = [0, full, ...variableMasks(n, length)];
  let start = 0;
  for (const functionMask of freeFunctions) start |= 1 << functionMask;
  if (start & (1 << targetMask)) {
    return {
      n,
      targetMask,
      found: true,
      minDagGates: 0,
      gates: [],
      freeFunctions,
      outputMask: targetMask,
    };
  }

  const states = 1 << totalFunctions;
  const distance = new Int16Array(states).fill(-1);
  const parent = new Int32Array(states).fill(-1);
  const added = new Int8Array(states).fill(-1);
  const left = new Int8Array(states).fill(-1);
  const right = new Int8Array(states).fill(-1);
  const queue = [start];
  distance[start] = 0;
  let foundState = -1;
  const targetBit = 1 << targetMask;

  for (let head = 0; head < queue.length && foundState < 0; head += 1) {
    const state = queue[head];
    const functions = [];
    for (let functionMask = 0; functionMask < totalFunctions; functionMask += 1) {
      if (state & (1 << functionMask)) functions.push(functionMask);
    }
    for (const a of functions) {
      for (const b of functions) {
        const c = (~(a & b)) & full;
        if (state & (1 << c)) continue;
        const next = state | (1 << c);
        if (distance[next] !== -1) continue;
        distance[next] = distance[state] + 1;
        parent[next] = state;
        added[next] = c;
        left[next] = a;
        right[next] = b;
        queue.push(next);
        if (next & targetBit) {
          foundState = next;
          break;
        }
      }
      if (foundState >= 0) break;
    }
  }

  if (foundState < 0) {
    return { n, targetMask, found: false, minDagGates: null, gates: [], freeFunctions, outputMask: targetMask };
  }

  const gates = [];
  for (let state = foundState; state !== start; state = parent[state]) {
    gates.push({ op: 'nand', left: left[state], right: right[state], output: added[state] });
  }
  gates.reverse();
  return {
    n,
    targetMask,
    found: true,
    minDagGates: gates.length,
    gates,
    freeFunctions,
    outputMask: targetMask,
  };
}

function algebraicNormalForm(n, text) {
  const { bits, length } = parseTruthTable(n, text);
  const coefficients = bits.split('').map((bit) => Number(bit));
  for (let variable = 0; variable < n; variable += 1) {
    for (let mask = 0; mask < length; mask += 1) {
      if (mask & (1 << variable)) coefficients[mask] ^= coefficients[mask ^ (1 << variable)];
    }
  }
  const terms = [];
  let degree = 0;
  for (let mask = 0; mask < length; mask += 1) {
    if (coefficients[mask] === 0) continue;
    degree = Math.max(degree, popcount(mask));
    const variables = [];
    for (let variable = 1; variable <= n; variable += 1) {
      if (mask & (1 << (n - variable))) variables.push(`x${variable}`);
    }
    terms.push({ mask, term: variables.length === 0 ? '1' : variables.join('') });
  }
  return {
    n,
    truthTable: bits,
    weight: bits.split('').filter((bit) => bit === '1').length,
    algebraicDegree: degree,
    coefficientCount: terms.length,
    anf: terms.length === 0 ? '0' : terms.map((entry) => entry.term).join(' + '),
    terms,
  };
}

function popcount(value) {
  let count = 0;
  let x = value;
  while (x > 0) {
    count += x & 1;
    x >>>= 1;
  }
  return count;
}

function permanent(matrix) {
  const n = matrix.length;
  if (n === 0) return 1;
  let total = 0;
  for (let column = 0; column < n; column += 1) {
    const minor = matrix.slice(1).map((row) => row.filter((_, index) => index !== column));
    total += matrix[0][column] * permanent(minor);
  }
  return total;
}

function determinant(matrix) {
  const n = matrix.length;
  if (n === 0) return 1;
  let total = 0;
  for (let column = 0; column < n; column += 1) {
    const minor = matrix.slice(1).map((row) => row.filter((_, index) => index !== column));
    const term = matrix[0][column] * determinant(minor);
    total += (column % 2 === 0 ? 1 : -1) * term;
  }
  return total;
}

function validateMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 1 || matrix.length > 6) {
    throw new Error('matrix must have size 1..6');
  }
  const n = matrix.length;
  for (const row of matrix) {
    if (!Array.isArray(row) || row.length !== n) throw new Error('matrix must be square');
    for (const value of row) {
      if (!Number.isInteger(value)) throw new Error('matrix entries must be integers');
    }
  }
  return n;
}

export function executeCircuit(args) {
  try {
    if (args.action === 'help') {
      return {
        ok: true,
        tool: 'pnp_circuit',
        actions: {
          synth: 'Exact minimum NAND formula size (tree, no sharing) for a truth table, n<=3.',
          dag: 'Exact minimum NAND DAG circuit size for a truth table, n<=2; returns a gate netlist.',
          anf: 'Algebraic normal form, degree, weight and coefficient count, n<=8.',
          stats: 'Distribution of minimum NAND formula size over all functions, n=1..3.',
          permanent: 'Permanent and determinant of a square integer matrix, n<=6.',
        },
        circuitModel: 'Inputs and constants 0/1 are free; each 2-input NAND costs one gate; NOT is NAND(x,x). synth is tree-formula size; dag is DAG circuit size with shared subcircuits. They are different models.',
      };
    }
    if (args.action === 'examples') {
      return {
        ok: true,
        examples: [
          { action: 'synth', n: 2, truthTable: '0110', maxGates: 20 },
          { action: 'dag', n: 2, truthTable: '0110' },
          { action: 'anf', n: 2, truthTable: '0110' },
          { action: 'stats' },
          { action: 'permanent', matrix: [[1, 1], [1, 0]] },
        ],
      };
    }
    if (args.action === 'synth') {
      const n = Number.isInteger(args.n) ? args.n : 2;
      if (n < 1 || n > 3) throw new Error('synth supports n between 1 and 3');
      const maxGates = Number.isInteger(args.maxGates) ? args.maxGates : 20;
      if (maxGates < 1 || maxGates > 20) throw new Error('maxGates must be 1..20');
      const parsed = parseTruthTable(n, args.truthTable);
      const result = synthesizeNand(n, truthTableMask(n, parsed), maxGates);
      return {
        ok: true,
        n,
        truthTable: parsed.bits,
        found: result.found,
        minNandFormulaGates: result.found ? result.cost : null,
        formula: result.circuit,
        model: 'formula/tree model: inputs and constants free; 2-input NAND gates counted; repeated subformulas counted separately; NOT = NAND(x,x)',
      };
    }
    if (args.action === 'dag') {
      const n = Number.isInteger(args.n) ? args.n : 2;
      if (n < 1 || n > 2) throw new Error('dag supports n between 1 and 2');
      const parsed = parseTruthTable(n, args.truthTable);
      return {
        ok: true,
        n,
        truthTable: parsed.bits,
        ...dagSynthesis(n, truthTableMask(n, parsed)),
        model: 'DAG circuit model: inputs and constants 0/1 are free; each 2-input NAND costs one gate; shared subcircuits counted once; NOT = NAND(x,x)',
      };
    }
    if (args.action === 'anf') {
      const n = Number.isInteger(args.n) ? args.n : 2;
      if (n < 1 || n > 8) throw new Error('anf supports n between 1 and 8');
      return { ok: true, ...algebraicNormalForm(n, args.truthTable) };
    }
    if (args.action === 'stats') {
      return {
        ok: true,
        results: [1, 2, 3].map((n) => synthesisStats(n, 20)),
        model: 'formula/tree model: inputs and constants free; 2-input NAND gates counted; repeated subformulas counted separately; NOT = NAND(x,x)',
      };
    }
    if (args.action === 'permanent') {
      const matrix = args.matrix;
      const size = validateMatrix(matrix);
      const permanentValue = permanent(matrix);
      const determinantValue = determinant(matrix);
      if (!Number.isSafeInteger(permanentValue) || !Number.isSafeInteger(determinantValue)) {
        throw new Error('permanent/determinant exceeds JavaScript safe integer range; use smaller entries');
      }
      return {
        ok: true,
        size,
        permanent: permanentValue,
        determinant: determinantValue,
      };
    }
    return { ok: false, error: `unknown action: ${String(args.action)}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
