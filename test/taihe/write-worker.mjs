// Child-process helper for the cross-process write-lock test.
import { apply } from '../../lib/taihe/index.js';

const [workspace, sessionId, requestId, title, startAtRaw] = process.argv.slice(2);
const tools = new Map();
let dispose = null;
let result = { ok: false, error: 'not-run' };

try {
  dispose = apply({
    tools: {
      register(definition) {
        tools.set(definition.name, definition);
        return () => tools.delete(definition.name);
      },
    },
    systemPrompt: {
      section() {
        return () => {};
      },
    },
  }, {});
  const waitMs = Math.max(0, Number(startAtRaw || 0) - Date.now());
  if (waitMs > 0) await new Promise((resolveWait) => setTimeout(resolveWait, waitMs));
  const frame = {
    requestId,
    title,
    question: '跨进程写入是否保留全部记录？',
    scope: '锁测试',
    nonGoals: ['不测溢出'],
    stakeholders: ['维护者'],
    levels: [{ level: 'individual', effect: '写入' }, { level: 'community', effect: '共享台账' }],
    empiricalClaims: [{ claim: '每次写入产生一个案卷', status: 'tested' }],
    valuePremises: [{ value: '不丢已报告成功的记录', basis: '锁与 fsync' }],
    successCriteria: ['四个案卷都在'],
    falsifier: '记录数小于 4',
    stopLine: '任一 worker 失败即停止',
    owner: 'worker',
  };
  const toolResult = await tools.get('weiyang_taihe').execute({ op: 'frame', args: frame }, {
    agent: { session: { id: sessionId, header: { cwd: workspace } } },
  });
  result = {
    ok: toolResult.ok === true,
    error: toolResult.error || null,
    id: toolResult.caseId || null,
    order: toolResult.record?.order || null,
    replayed: toolResult.replayed === true,
  };
} catch (error) {
  result = { ok: false, error: String(error?.message || error) };
} finally {
  if (typeof dispose === 'function') dispose();
}
process.stdout.write(`${JSON.stringify(result)}\n`);
if (!result.ok) process.exitCode = 1;
