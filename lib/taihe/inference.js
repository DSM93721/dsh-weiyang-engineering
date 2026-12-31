// Formal checks for a Nyaya-inspired inference record. This checks the
// five-member presentation the caller supplied, not the truth of the premises
// or the soundness of the generalization; results are self-reported structure.
import { isPlainObject } from './core.js';

const clean = (value) => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export function checkInference(input) {
  const defects = [];
  if (!isPlainObject(input)) {
    return { wellFormed: false, defects: ['inference must be an object'], witness: null, counterexampleCount: 0 };
  }
  const subject = clean(input.subject);
  const sadhya = clean(input.sadhya);
  const hetu = clean(input.hetu);
  if (!subject) defects.push('missing subject');
  if (!sadhya) defects.push('missing sadhya');
  if (!hetu) defects.push('missing hetu');
  if (subject && sadhya && subject === sadhya) defects.push('subject and sadhya are identical');
  if (subject && hetu && subject === hetu) defects.push('subject and hetu are identical');
  if (sadhya && hetu && sadhya === hetu) defects.push('sadhya and hetu are identical');
  if (input.pakshadharmata !== true) defects.push('pakshadharmata must be true (the hetu must be present in the subject/paksa)');
  for (const key of ['pakshaBasis', 'vyapti', 'vyaptiBasis']) {
    if (typeof input[key] !== 'string' || !input[key].trim()) defects.push(`missing ${key}`);
  }
  const examples = Array.isArray(input.examples) ? input.examples : [];
  if (!examples.length) defects.push('at least one example is required');
  let witness = null;
  let counterexampleCount = 0;
  examples.forEach((example, index) => {
    if (!isPlainObject(example)) {
      defects.push(`examples[${index}] must be an object`);
      return;
    }
    if (typeof example.case !== 'string' || !example.case.trim()) defects.push(`examples[${index}].case is required`);
    if (typeof example.hasHetu !== 'boolean') defects.push(`examples[${index}].hasHetu must be boolean`);
    if (typeof example.hasSadhya !== 'boolean') defects.push(`examples[${index}].hasSadhya must be boolean`);
    if (example.hasHetu === true && example.hasSadhya === false) {
      counterexampleCount += 1;
      defects.push(`examples[${index}] is a counterexample: hetu present without sadhya`);
    }
    if ((example.hasHetu === true && example.hasSadhya === true) || (example.hasHetu === false && example.hasSadhya === false)) {
      if (!witness) witness = { index, kind: example.hasHetu ? 'positive' : 'negative', case: example.case };
    }
  });
  if (!witness) defects.push('no positive (hetu+sadhya) or negative (neither) witness example');
  return { wellFormed: defects.length === 0, defects, witness, counterexampleCount, conclusion: 'FORM-VALID only, not truth' };
}
