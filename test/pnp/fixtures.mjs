import assert from 'node:assert/strict';
import { apply } from '../../lib/pnp/index.js';

export function execFor(cwd, sessionId = 'session-pnp') {
  return { agent: { id: sessionId, session: { id: sessionId, header: { cwd } } } };
}

export function makePnpHarness() {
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
  const tool = (name) => {
    const found = registered.find((item) => item.name === name);
    assert.ok(found, `tool not registered: ${name}`);
    return found;
  };
  return { registered, dispose, tool, call: (name, args, exec) => tool(name).execute(args, exec) };
}
