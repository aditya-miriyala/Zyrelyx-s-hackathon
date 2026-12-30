import { createAgent } from './agent.js';
import { createChecker } from './checker.js';
import { broken, formatGuard, parseGuard } from './payout.js';
export { payout, features } from './payout.js';

function assess(check, patch, examples = 0, examined = 0) {
  const code = formatGuard(patch);
  const score = check(patch);
  const accepted = score.passed === score.total;
  const reason = accepted
    ? 'Every payout matched the reference rules at every event, including reserved cases.'
    : (score.failure?.description ?? 'Reserved checks failed. Their event streams are withheld.');
  return { code, patch, examples, examined, accepted, reason, ...score };
}

export function checkGuard(code, seed = 42) {
  const patch = parseGuard(code);
  return assess(createChecker(seed), patch);
}

export function repair({ maxAttempts = 5, seed = 42, code = formatGuard(broken) } = {}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 0 || maxAttempts > 10) {
    throw new RangeError('Attempt budget must be an integer from 0 to 10.');
  }
  const start = performance.now();
  const check = createChecker(seed);
  const source = parseGuard(code);
  const baseline = assess(check, source);
  const agent = createAgent(source);
  const attempts = [];
  let result = baseline;
  while (!result.accepted && attempts.length < maxAttempts) {
    // Never train on reserved cases or scores. If only reserved cases failed,
    // stop without releasing any patch.
    if (!result.failure) break;
    const next = agent.propose(result.failure);
    if (!next) break;
    result = assess(check, next.patch, next.examples, next.examined);
    attempts.push(result);
  }
  return {
    seed,
    maxAttempts,
    baseline,
    attempts,
    accepted: result.accepted,
    patch: result.accepted ? result.patch : null,
    elapsedMs: performance.now() - start,
  };
}
