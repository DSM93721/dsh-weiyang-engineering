// Static, non-binding "method habits" digest. It belongs to the static
// weiyang_method tool definition and map output; it is never auto-injected as
// a runtime-context block.
export const METHOD_HABITS_TEXT = [
  '方法习惯（静态工具提示，不是流程约束，可自由取舍；不限制推理路径）：',
  '- 数值/脚本结论我倾向先双实现对拍，留意位序、掩码宽度与边界取值；枚举先看全分布再报极值。',
  '- 写“渐近改进/下界”前先问：这是有限 w 的检查还是极限论证？写“否定/不可能”前先问：对象是单个候选、子类还是全家族？条件是充分、必要还是充要？',
  '- 复核我倾向逐项 PASS/FAIL + 反例 + 精确替换文本；复核通过前把结论记为 conditional，复核记录与更正写进台账。',
  '- 卡片 id：dual-implementation-recompute、bit-layout-audit、unfiltered-enumeration、finite-vs-asymptotic、scope-implication-audit、review-correction-loop；需要展开时再用 weiyang_method{op:"brief", methods:[…]} 或 explain。',
].join('\n');
