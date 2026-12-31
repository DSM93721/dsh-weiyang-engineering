// P/NP LFP Lab: a small finite-model evaluator for positive Datalog, a
// monotone least-fixed-point fragment. It does not implement full FO(LFP), and
// it cannot prove non-definability or any P vs NP separation.
export const LFP_ACTIONS = ['run', 'examples', 'help'];

const MAX_ARITY = 12;
const MAX_BINDINGS = 100_000;
const MAX_ADDITIONS = 100_000;

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (depth < 0) throw new Error('unbalanced closing parenthesis');
    if (depth === 0 && ch === separator) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (depth !== 0) throw new Error('unbalanced parentheses');
  parts.push(text.slice(start).trim());
  return parts.filter((part) => part.length > 0);
}

function splitStatements(text) {
  return splitTopLevel(text, '.');
}

function parseTerm(raw) {
  const text = raw.trim();
  if (/^-?\d+$/.test(text)) return { kind: 'const', value: Number(text) };
  if (/^[a-z_][A-Za-z0-9_]*$/.test(text)) return { kind: 'var', name: text };
  throw new Error(`invalid term: ${text}`);
}

function parseAtom(raw) {
  const text = raw.trim();
  const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*)\)$/.exec(text);
  if (!match) throw new Error(`invalid atom: ${text}`);
  const name = match[1];
  const body = match[2].trim();
  const terms = body.length === 0 ? [] : splitTopLevel(body, ',').map(parseTerm);
  if (terms.length > MAX_ARITY) throw new Error(`atom arity exceeds ${MAX_ARITY}: ${name}`);
  return { name, terms };
}

function parseRule(raw) {
  const text = raw.trim();
  const index = text.indexOf(':-');
  if (index < 0) throw new Error(`rule expected but no :- found: ${text}`);
  const head = parseAtom(text.slice(0, index));
  const body = splitTopLevel(text.slice(index + 2), ',').map(parseAtom);
  if (body.length === 0) throw new Error(`rule has empty body: ${text}`);
  const bodyVars = new Set();
  for (const atom of body) {
    for (const term of atom.terms) if (term.kind === 'var') bodyVars.add(term.name);
  }
  for (const term of head.terms) {
    if (term.kind === 'var' && !bodyVars.has(term.name)) {
      throw new Error(`unsafe rule: head variable ${term.name} does not occur in the body`);
    }
  }
  return { head, body };
}

function makeProgram(domainSize, factStrings, ruleStrings) {
  const domain = Number.isInteger(domainSize) ? domainSize : 4;
  if (domain < 1 || domain > 30) throw new Error('domainSize must be an integer between 1 and 30');
  const relations = new Map();
  const facts = [];
  const rules = [];
  let constantMax = -1;

  const register = (atom) => {
    const existing = relations.get(atom.name);
    if (existing === undefined) relations.set(atom.name, atom.terms.length);
    else if (existing !== atom.terms.length) {
      throw new Error(`arity mismatch for relation ${atom.name}`);
    }
  };

  for (const source of factStrings ?? []) {
    if (typeof source !== 'string') throw new Error('facts and rules must contain strings');
    for (const statement of splitStatements(source)) {
      if (statement.includes(':-')) throw new Error('facts array contains a rule; put rules in rules');
      const atom = parseAtom(statement);
      register(atom);
      for (const term of atom.terms) {
        if (term.kind !== 'const') throw new Error(`fact ${statement} contains a variable`);
        constantMax = Math.max(constantMax, term.value);
      }
      facts.push(atom);
    }
  }

  for (const source of ruleStrings ?? []) {
    if (typeof source !== 'string') throw new Error('facts and rules must contain strings');
    for (const statement of splitStatements(source)) {
      const rule = parseRule(statement);
      register(rule.head);
      for (const atom of rule.body) register(atom);
      for (const atom of [rule.head, ...rule.body]) {
        for (const term of atom.terms) {
          if (term.kind === 'const') constantMax = Math.max(constantMax, term.value);
        }
      }
      rules.push(rule);
    }
  }

  if (constantMax >= domain) {
    throw new Error(`constant ${constantMax} is outside domain 0..${domain - 1}`);
  }
  return { domain, relations, facts, rules };
}

function matchAtom(atom, tuple, binding) {
  if (tuple.length !== atom.terms.length) return null;
  const next = { ...binding };
  for (let i = 0; i < atom.terms.length; i += 1) {
    const term = atom.terms[i];
    const value = tuple[i];
    if (term.kind === 'const') {
      if (value !== term.value) return null;
    } else if (Object.prototype.hasOwnProperty.call(next, term.name)) {
      if (next[term.name] !== value) return null;
    } else {
      next[term.name] = value;
    }
  }
  return next;
}

function sortTuples(tuples) {
  return tuples.sort((a, b) => {
    const length = Math.max(a.length, b.length);
    for (let i = 0; i < length; i += 1) {
      const difference = (a[i] ?? 0) - (b[i] ?? 0);
      if (difference !== 0) return difference;
    }
    return 0;
  });
}

function tupleKey(tuple) {
  return tuple.join(',');
}

function runProgram(program, maxIterations) {
  const state = new Map();
  for (const [name, arity] of program.relations) state.set(name, { arity, tuples: new Map() });
  for (const fact of program.facts) {
    const tuple = fact.terms.map((term) => term.value);
    state.get(fact.name).tuples.set(tupleKey(tuple), tuple);
  }

  let iterations = 0;
  let converged = true;
  for (; iterations < maxIterations; iterations += 1) {
    const additions = new Map();
    for (const rule of program.rules) {
      let bindings = [{}];
      for (const atom of rule.body) {
        const relation = state.get(atom.name);
        const next = [];
        for (const binding of bindings) {
          for (const tuple of relation.tuples.values()) {
            const matched = matchAtom(atom, tuple, binding);
            if (matched) next.push(matched);
          }
        }
        bindings = next;
        if (bindings.length > MAX_BINDINGS) {
          throw new Error(`evaluation too large: more than ${MAX_BINDINGS} bindings; reduce domain, facts or rule body`);
        }
        if (bindings.length === 0) break;
      }
      for (const binding of bindings) {
        const tuple = rule.head.terms.map((term) => {
          if (term.kind === 'const') return term.value;
          if (!Object.prototype.hasOwnProperty.call(binding, term.name)) {
            throw new Error(`unbound head variable ${term.name}`);
          }
          return binding[term.name];
        });
        const key = `${rule.head.name}(${tuple.join(',')})`;
        if (!additions.has(key)) additions.set(key, { name: rule.head.name, tuple });
        if (additions.size > MAX_ADDITIONS) {
          throw new Error(`evaluation too large: more than ${MAX_ADDITIONS} candidate tuples in one iteration`);
        }
      }
    }
    let changed = false;
    for (const { name, tuple } of additions.values()) {
      const relation = state.get(name);
      const key = tupleKey(tuple);
      if (!relation.tuples.has(key)) {
        relation.tuples.set(key, tuple);
        changed = true;
      }
    }
    if (!changed) {
      converged = true;
      iterations += 1;
      break;
    }
    converged = false;
  }
  if (iterations >= maxIterations && !converged) converged = false;
  return { state, iterations, converged };
}

export function runDatalog(args) {
  const maxIterations = Number.isInteger(args.maxIterations) ? args.maxIterations : 1000;
  if (maxIterations < 1 || maxIterations > 10000) {
    throw new Error('maxIterations must be an integer between 1 and 10000');
  }
  const program = makeProgram(args.domainSize, args.facts, args.rules);
  const result = runProgram(program, maxIterations);
  const relations = Object.fromEntries([...result.state.keys()].sort().map((name) => {
    const relation = result.state.get(name);
    const tuples = sortTuples([...relation.tuples.values()].map((tuple) => [...tuple]));
    return [name, { arity: relation.arity, count: tuples.length, tuples }];
  }));
  let queryResult = null;
  if (args.query) {
    const text = String(args.query).trim();
    if (text.includes('(')) {
      const atom = parseAtom(text);
      if (atom.terms.some((term) => term.kind !== 'const')) {
        throw new Error('query atom for membership must contain only constants');
      }
      const relation = result.state.get(atom.name);
      const tuple = atom.terms.map((term) => term.value);
      queryResult = {
        kind: 'membership',
        atom: text,
        holds: relation !== undefined && relation.tuples.has(tupleKey(tuple)),
      };
    } else {
      const relation = result.state.get(text);
      queryResult = {
        kind: 'relation',
        name: text,
        count: relation === undefined ? 0 : relation.tuples.size,
        tuples: relation === undefined ? [] : sortTuples([...relation.tuples.values()].map((tuple) => [...tuple])),
      };
    }
  }
  return {
    ok: true,
    domainSize: program.domain,
    iterations: result.iterations,
    converged: result.converged,
    relations,
    queryResult,
    note: 'Positive Datalog (a monotone LFP fragment). No negation, counting, built-in order, or proof of non-definability.',
  };
}

export function executeLfp(args) {
  try {
    if (args.action === 'help') {
      return {
        ok: true,
        tool: 'pnp_lfp',
        syntax: {
          fact: 'E(0,1).',
          rule: 'R(x,y) :- E(x,y).',
          example: 'R(x,z) :- R(x,y), E(y,z).',
        },
        limits: [
          'Positive Datalog only: no negation, no counting, no aggregation, no built-in order.',
          'Variables are lowercase identifiers; terms are variables or integer constants.',
          'Heads must be safe: every head variable must occur in the body.',
          'This is a monotone LFP fragment, not full FO(LFP).',
          'Small finite-model guard: domain 1..30, at most 12 terms per atom, and bounded intermediate bindings/candidates.',
        ],
      };
    }
    if (args.action === 'examples') {
      return {
        ok: true,
        examples: [
          {
            name: 'directed reachability',
            domainSize: 5,
            facts: ['E(0,1)', 'E(1,2)', 'E(2,3)', 'E(3,4)'],
            rules: ['R(x,y) :- E(x,y)', 'R(x,z) :- R(x,y), E(y,z)'],
            query: 'R',
          },
          {
            name: 'cycle membership',
            domainSize: 3,
            facts: ['E(0,1)', 'E(1,2)', 'E(2,0)'],
            rules: ['R(x,y) :- E(x,y)', 'R(x,z) :- R(x,y), E(y,z)'],
            query: 'R(0,2)',
          },
        ],
      };
    }
    if (args.action === 'run') return runDatalog(args);
    return { ok: false, error: `unknown action: ${String(args.action)}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
