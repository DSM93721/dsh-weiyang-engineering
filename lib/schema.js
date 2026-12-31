// Input schemas for the stateful `weiyang` dispatcher and the stateless
// `weiyang_check` calculator. Values are intentionally small and bounded.

const text = (min = 1, max = 2000) => ({ type: 'string', minLength: min, maxLength: max });
const textList = (minItems, maxItems, itemMax = 600) => ({
  type: 'array',
  minItems,
  maxItems,
  items: text(1, itemMax),
});
const range = {
  type: 'object',
  properties: {
    lo: { type: 'number', minimum: 0, maximum: 1 },
    hi: { type: 'number', minimum: 0, maximum: 1 },
  },
  required: ['lo', 'hi'],
  additionalProperties: false,
};
const object = (properties, required, additionalProperties = false) => ({
  type: 'object',
  properties,
  required,
  additionalProperties,
});
const latency = { type: 'string', enum: ['fast', 'medium', 'slow'] };
const risk = { type: 'string', enum: ['low', 'medium', 'high'] };
const campaignBudget = object(
  {
    rounds: { type: 'integer', minimum: 1, maximum: 1000 },
    costUnits: { type: 'integer', minimum: 1, maximum: 100000 },
    staleRounds: { type: 'integer', minimum: 1, maximum: 50 },
  },
  ['rounds', 'costUnits', 'staleRounds'],
);

const hypothesisInput = object(
  {
    claim: text(1, 600),
    role: { type: 'string', enum: ['primary', 'rival', 'null', 'subsidiary'] },
    prior: range,
    falsifier: text(1, 600),
  },
  ['claim', 'role', 'prior', 'falsifier'],
);

const predictionPair = object(
  {
    ifTrue: text(1, 800),
    ifFalse: text(1, 800),
  },
  ['ifTrue', 'ifFalse'],
);

const likelihoodPair = object(
  {
    ifTrue: range,
    ifFalse: range,
  },
  ['ifTrue', 'ifFalse'],
);

const option = object(
  {
    label: text(1, 120),
    action: text(1, 500),
    costUnits: { type: 'integer', minimum: 0, maximum: 1000 },
    risk,
    reversible: { type: 'boolean' },
    statusQuo: { type: 'boolean' },
  },
  ['label', 'action', 'costUnits', 'risk', 'reversible', 'statusQuo'],
);

const tripwire = object(
  {
    signal: text(1, 300),
    response: text(1, 300),
    owner: text(1, 120),
  },
  ['signal', 'response', 'owner'],
);

const disposition = object(
  {
    contestId: text(1, 120),
    disposition: { type: 'string', enum: ['accepted', 'rejected', 'overridden'] },
    note: text(1, 500),
  },
  ['contestId', 'disposition', 'note'],
);

export const OP_SCHEMAS = {
  map: object({}, []),
  status: object({ campaignId: text(1, 120) }, []),
  'campaign.open': object(
    {
      title: text(1, 160),
      question: text(1, 2000),
      stakes: text(1, 1200),
      nonGoals: textList(1, 8),
      baseline: text(1, 2000),
      successCriteria: textList(1, 8),
      falsifiers: textList(1, 8),
      budget: campaignBudget,
      hypotheses: { type: 'array', minItems: 2, maxItems: 6, items: hypothesisInput },
      owner: text(1, 120),
      tags: textList(0, 8, 60),
    },
    ['title', 'question', 'stakes', 'nonGoals', 'baseline', 'successCriteria', 'falsifiers', 'budget', 'hypotheses', 'owner'],
  ),
  'campaign.update': object(
    {
      campaignId: text(1, 120),
      action: { type: 'string', enum: ['pause', 'resume', 'close', 'reopen', 'amendBudget'] },
      note: text(1, 600),
      budget: campaignBudget,
    },
    ['campaignId', 'action', 'note'],
  ),
  'hypothesis.add': object(
    {
      campaignId: text(1, 120),
      ...hypothesisInput.properties,
    },
    ['campaignId', 'claim', 'role', 'prior', 'falsifier'],
  ),
  'hypothesis.update': object(
    {
      hypothesisId: text(1, 120),
      status: { type: 'string', enum: ['open', 'weakened', 'dormant', 'retired'] },
      reason: text(1, 600),
    },
    ['hypothesisId', 'status', 'reason'],
  ),
  'probe.plan': object(
    {
      campaignId: text(1, 120),
      hypothesisId: text(1, 120),
      rivalId: text(1, 120),
      question: text(1, 800),
      predictions: predictionPair,
      costUnits: { type: 'integer', minimum: 1, maximum: 100 },
      stopIf: text(1, 500),
      instrumentId: text(1, 120),
    },
    ['campaignId', 'hypothesisId', 'question', 'predictions', 'costUnits', 'stopIf'],
  ),
  'probe.drop': object(
    {
      probeId: text(1, 120),
      reason: text(1, 600),
    },
    ['probeId', 'reason'],
  ),
  'probe.result': object(
    {
      probeId: text(1, 120),
      observation: text(1, 2000),
      source: text(1, 1000),
      access: { type: 'string', enum: ['direct', 'surrogate', 'reported', 'model', 'other'] },
      quality: { type: 'string', enum: ['strong', 'moderate', 'weak'] },
      likelihood: likelihoodPair,
      notes: text(1, 1200),
    },
    ['probeId', 'observation', 'source', 'access', 'quality', 'likelihood'],
  ),
  contest: object(
    {
      campaignId: text(1, 120),
      targetType: { type: 'string', enum: ['campaign', 'hypothesis', 'probe', 'instrument', 'decision'] },
      targetId: text(1, 120),
      strongestObjection: text(1, 1200),
      basis: text(1, 1200),
      response: text(1, 1200),
      status: { type: 'string', enum: ['open', 'addressed', 'conceded'] },
      reviewer: { type: 'string', enum: ['self', 'fresh', 'other'] },
      reviewNote: text(1, 500),
    },
    ['campaignId', 'targetType', 'targetId', 'strongestObjection', 'basis', 'status', 'reviewer'],
  ),
  decision: object(
    {
      campaignId: text(1, 120),
      question: text(1, 800),
      options: { type: 'array', minItems: 2, maxItems: 6, items: option },
      chosen: text(1, 120),
      rationale: text(1, 1500),
      assumptions: textList(1, 6),
      tripwires: { type: 'array', minItems: 1, maxItems: 5, items: tripwire },
      stopLine: text(1, 600),
      reviewTrigger: text(1, 600),
      owner: text(1, 120),
      objectionDisposition: { type: 'array', minItems: 0, maxItems: 10, items: disposition },
      compensation: text(1, 1000),
    },
    ['campaignId', 'question', 'options', 'chosen', 'rationale', 'assumptions', 'tripwires', 'stopLine', 'reviewTrigger', 'owner'],
  ),
  forge: object(
    {
      campaignId: text(1, 120),
      name: text(1, 160),
      purpose: text(1, 800),
      interface: text(1, 1200),
      use: text(1, 1000),
      costUnits: { type: 'integer', minimum: 0, maximum: 1000 },
      latency,
      status: { type: 'string', enum: ['idea', 'prototype', 'verified', 'retired'] },
      verification: text(1, 1000),
      limits: textList(1, 6),
      owner: text(1, 120),
      artifact: text(1, 500),
    },
    ['name', 'purpose', 'interface', 'use', 'costUnits', 'latency', 'status', 'verification', 'limits', 'owner'],
  ),
  forecast: object(
    {
      campaignId: text(1, 120),
      linkedHypothesisId: text(1, 120),
      question: text(1, 800),
      probability: { type: 'number', minimum: 0, maximum: 1 },
      resolutionCriteria: text(1, 1000),
      resolveBy: text(1, 300),
      owner: text(1, 120),
    },
    ['question', 'probability', 'resolutionCriteria', 'resolveBy', 'owner'],
  ),
  'forecast.resolve': object(
    {
      forecastId: text(1, 120),
      outcome: { type: 'boolean' },
      evidence: text(1, 1500),
      resolvedBy: text(1, 120),
    },
    ['forecastId', 'outcome', 'evidence', 'resolvedBy'],
  ),
  cycle: object(
    {
      campaignId: text(1, 120),
      learned: text(1, 1500),
      newSubstantive: { type: 'boolean' },
      blockers: textList(0, 8),
      nextStep: text(1, 800),
    },
    ['campaignId', 'learned', 'newSubstantive', 'nextStep'],
  ),
  next: object({ campaignId: text(1, 120) }, []),
  brief: object({ campaignId: text(1, 120) }, ['campaignId']),
  handoff: object(
    {
      campaignId: text(1, 120),
      recipient: text(1, 160),
      nextAction: text(1, 1000),
      notes: text(1, 1500),
      artifacts: textList(0, 8, 500),
    },
    ['campaignId', 'recipient', 'nextAction'],
  ),
};

export const CHECK_SCHEMAS = {
  'bayes:update': object(
    {
      prior: range,
      likelihood: likelihoodPair,
    },
    ['prior', 'likelihood'],
  ),
  'calibration:score': object(
    {
      forecasts: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        items: object(
          {
            probability: { type: 'number', minimum: 0, maximum: 1 },
            outcome: { type: 'boolean' },
          },
          ['probability', 'outcome'],
        ),
      },
    },
    ['forecasts'],
  ),
};

export const REQUEST_ID_SCHEMA = {
  type: 'string',
  pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$',
  maxLength: 120,
  description: '可选幂等键；在同一 op 内唯一（存储键为 op:requestId），不同 op 可复用。',
};

for (const op of [
  'campaign.open', 'campaign.update', 'hypothesis.add', 'hypothesis.update',
  'probe.plan', 'probe.drop', 'probe.result', 'contest', 'decision', 'forge',
  'forecast', 'forecast.resolve', 'cycle', 'handoff',
]) {
  OP_SCHEMAS[op].properties.requestId = REQUEST_ID_SCHEMA;
}

export const OP_NAMES = Object.keys(OP_SCHEMAS);
export const CHECK_OPS = Object.keys(CHECK_SCHEMAS);
