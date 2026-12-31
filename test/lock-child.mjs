// Child process for the multi-process lock regression. No test framework here:
// the parent verifies stdout JSON and the final ledger.
import { runWrite } from '../lib/store.js';

const ws = process.env.WEYIANG_TEST_WS;
const campaignId = process.env.WEYIANG_TEST_CID;
const startAt = Number(process.env.WEYIANG_TEST_START);
const index = Number(process.env.WEYIANG_TEST_INDEX);
const wait = new Int32Array(new SharedArrayBuffer(4));
for (;;) {
  const remaining = startAt - Date.now();
  if (remaining <= 0) break;
  Atomics.wait(wait, 0, 0, Math.min(remaining, 5));
}
const result = runWrite({
  op: 'cycle',
  args: { campaignId, learned: `并发写入 ${index}`, newSubstantive: true, nextStep: '父进程核对' },
  requestId: `race-${index}`,
  workspace: ws,
  sessionId: `child-${index}`,
  now: Date.now(),
});
process.stdout.write(JSON.stringify({ index, ok: result.ok, error: result.error || null }));
