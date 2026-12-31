import assert from 'node:assert/strict';
import { apply } from '../lib/index.js';

export function campaignArgs(overrides = {}) {
  return {
    title: '开放问题的一个小切口',
    question: '方法 A 是否比现状基线 B 更能产生可复核的新结果？',
    stakes: '决定下一轮把预算投给哪条路线',
    nonGoals: ['不把有限模型当作一般定理'],
    baseline: '现状基线 B：便宜、可重复，但只覆盖小样本',
    successCriteria: ['产生一个可复核、能改变下一步的小结果'],
    falsifiers: ['重复两次后结果与基线无差异'],
    budget: { rounds: 6, costUnits: 20, staleRounds: 2 },
    hypotheses: [
      { claim: '方法 A 有额外增益', role: 'primary', prior: { lo: 0.35, hi: 0.6 }, falsifier: '同条件下与 B 无差异' },
      { claim: '现状基线 B 已足够', role: 'null', prior: { lo: 0.4, hi: 0.65 }, falsifier: 'B 在关键子集上系统性失败' },
    ],
    owner: 'lead',
    tags: ['demo'],
    ...overrides,
  };
}

export function execFor(cwd, sessionId = 'session-test') {
  return { agent: { id: sessionId, session: { id: sessionId, header: { cwd } } } };
}

export function makeHarness() {
  const registered = [];
  const sections = [];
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
    systemPrompt: {
      section(definition) {
        sections.push(definition);
        return () => {
          const index = sections.indexOf(definition);
          if (index >= 0) sections.splice(index, 1);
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
  return { registered, sections, dispose, tool, ctx, call: (name, args, exec) => tool(name).execute(args, exec) };
}
