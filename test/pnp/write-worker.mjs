// Child-process helper for the PNP claim-store write-lock test.
import { apply } from '../../lib/pnp/index.js';

const [workspace, id, startAtRaw] = process.argv.slice(2);
const tools = new Map();
let dispose = null;
let result = { ok: false, error: 'not-run', id };

try {
  dispose = apply({
    tools: {
      register(definition) {
        tools.set(definition.name, definition);
        return () => tools.delete(definition.name);
      },
    },
  }, {});
  const waitMs = Math.max(0, Number(startAtRaw || 0) - Date.now());
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  const toolResult = await tools.get('pnp_lab').execute({
    action: 'claim_add', id, statement: `concurrent claim ${id}`, status: 'note',
  }, {
    agent: { session: { id: `worker-${id}`, header: { cwd: workspace } } },
  });
  result = { ok: toolResult.ok === true, error: toolResult.error || null, id };
} catch (error) {
  result = { ok: false, error: String(error?.message || error), id };
} finally {
  if (typeof dispose === 'function') dispose();
}
process.stdout.write(`${JSON.stringify(result)}\n`);
// PNP_BUSY is an allowed contention outcome in the parent test; keep the
// process itself healthy so callers can inspect that structured result.
if (!result.ok && result.error !== 'PNP_BUSY') process.exitCode = 1;
