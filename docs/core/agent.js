// A tiny counterexample-guided inductive synthesizer. Its only inputs are the
// original guard and public mistakes. There is no checker, rule or history API.
import { features, matches } from './payout.js';

// Enumerate conjunctions in order of size, preferring to reuse source literals
// on ties. Each feature is absent, positive or negative: 3^6 guards plus false.
function* programs(source) {
  const terms = [
    ...new Set([...source.filter((term) => term !== 'false'), ...features.flatMap((f) => [f, '!' + f])]),
  ];
  function* extend(start, prefix, left) {
    if (!left) {
      yield prefix;
      return;
    }
    for (let i = start; i < terms.length; i++) {
      const term = terms[i];
      const opposite = term.startsWith('!') ? term.slice(1) : '!' + term;
      if (!prefix.includes(opposite)) yield* extend(i + 1, [...prefix, term], left - 1);
    }
  }
  yield []; // true, the empty conjunction
  yield ['false'];
  for (let size = 1; size <= features.length; size++) yield* extend(0, [], size);
}

export function createAgent(source) {
  const examples = [];
  return {
    propose(failure) {
      // Only the first divergent prefix is diagnostic: the previous balance
      // matched. A surplus means a debit was needed, a deficit means skip it.
      if (!failure?.state || failure.actualCents === failure.expectedCents) return null;
      const debit = failure.actualCents > failure.expectedCents;
      examples.push({ state: { ...failure.state }, debit });
      let examined = 0;
      for (const patch of programs(source)) {
        examined++;
        if (examples.every((row) => matches(patch, row.state) === row.debit)) {
          return { patch, examples: examples.length, examined };
        }
      }
      return null;
    },
  };
}
