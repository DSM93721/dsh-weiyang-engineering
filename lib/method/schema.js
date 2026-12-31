// Input schema shared by the DSH tool and the programmatic method API.
import { METHOD_STAGE_IDS } from './catalog.js';

const text = (max) => ({ type: 'string', maxLength: max });
const list = { type: 'array', maxItems: 12, items: text(1000) };

export const METHOD_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    op: {
      type: 'string',
      enum: ['map', 'explain', 'select', 'brief', 'audit'],
      description: 'map 查方法卡；explain 解释一站；select 选方法；brief 生成紧凑方法语言；audit 做结构缺口审计。',
    },
    situation: {
      type: 'string',
      maxLength: 4000,
      description: '要处理的情境、问题或任务；select/brief 必填。',
    },
    goal: { type: 'string', maxLength: 2000, description: '可选目标、约束或期望产出。' },
    stage: {
      type: 'string',
      enum: METHOD_STAGE_IDS,
      description: '可选阶段：frame/probe/design/audit/incident/decide/handoff/learn。',
    },
    limit: { type: 'integer', description: '自动选择的方法数，1–8，默认 4。' },
    methods: {
      type: 'array',
      maxItems: 8,
      items: text(80),
      description: '显式方法 ID 或别名列表；提供时优先于自动选择。',
    },
    id: { type: 'string', maxLength: 80, description: 'explain 用的方法 ID 或别名。' },
    claim: { type: 'string', maxLength: 2000, description: 'audit 待审计的主张。' },
    scope: { type: 'string', maxLength: 2000, description: 'audit：范围或边界。' },
    baseline: { type: 'string', maxLength: 2000, description: 'audit：最强基线或替代方案。' },
    evidence: { type: 'string', maxLength: 4000, description: 'audit：可复核的证据摘要。' },
    falsifier: { type: 'string', maxLength: 2000, description: 'audit：证伪条件。' },
    alternatives: { ...list, description: 'audit：竞争解释或视角。' },
    assumptions: { ...list, description: 'audit：关键假设。' },
    unknowns: { ...list, description: 'audit：未决与未知。' },
    stopRule: { type: 'string', maxLength: 1000, description: 'audit：停止、回滚或重开条件。' },
    failureModes: { ...list, description: 'audit：失效模式。' },
    maintenance: { type: 'string', maxLength: 2000, description: 'audit：维护与承接责任。' },
  },
  required: ['op'],
  additionalProperties: false,
};
