import { trace } from './payout.js';
import { expectedBalances, rules } from './rules.js';

function fixture(events, feeBps) {
  return { events, feeBps, expected: expectedBalances(events, feeBps) };
}

function sale(saleId = 'A', grossCents = 10_000) {
  return { type: 'sale', id: 'sale-' + saleId, saleId, grossCents };
}

function event(type, saleId = 'A', suffix = '') {
  return { type, saleId, id: type + '-' + saleId + suffix };
}

function publicCases() {
  const cases = [];
  // Exhaust all orderings of 0–3 notifications after a sale, including
  // repeated delivery of the very same notification.
  function visit(events, feeBps, left) {
    cases.push(fixture(events, feeBps));
    if (left) {
      for (const kind of ['withdrawal', 'lost', 'refund']) {
        visit([...events, event(kind)], feeBps, left - 1);
      }
    }
  }
  for (const fee of rules.publicFees) visit([sale()], fee, 3);

  // Additional examples target the boundary between webhook and sale IDs,
  // the two-sale incident, duplicate sale captures and rounding ties.
  const lost = event('lost');
  const debit = event('withdrawal');
  const retry = event('withdrawal', 'A', '-retry');
  cases.push(
    fixture([sale(), sale('B', 5000), lost, debit], 1000),
    fixture([sale(), sale('B', 5000), debit, lost], 1000),
    fixture([sale(), debit, retry], 1000),
    fixture([sale(), lost, debit, retry], 1000),
    fixture([sale(), sale(), lost, debit], 1000),
    fixture([sale('A', 5), lost, debit], 1000),
    fixture([sale('A', 1), debit], 5000),
    fixture([sale('A', 99), event('refund'), retry], 725),
  );
  return cases;
}

// A deterministic stream for reproducible experiments; never a security seed.
function reservedCases(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError('Use a seed between 0 and 4294967295.');
  }
  let state = seed;
  function pick(items) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return items[Math.floor((state / 4294967296) * items.length)];
  }
  const kinds = ['lost', 'withdrawal', 'refund'];
  const cases = [];
  // Interleave two sales with unequal fees across cases, distinct webhook
  // retries and exact duplicates. Exercise cross-sale isolation on every seed.
  for (let i = 0; i < rules.reservedCases; i++) {
    const fee = rules.reservedFees[i % rules.reservedFees.length];
    const events = [
      sale('A', pick([1, 3, 199, 1000, 12_349, 98_765])),
      sale('B', pick([19, 37, 500, 9999, 53_003])),
      event(pick(['withdrawal', 'refund'])),
      event('withdrawal', 'B'),
    ];
    if (i % 2) events.splice(2, 0, event('lost'));
    if (i % 3) events.splice(events.length - 1, 0, event('lost', 'B'));
    for (let j = 0; j < 6; j++) {
      events.push(event(pick(kinds), pick(['A', 'B']), pick(['', '-again', '-' + j])));
    }
    cases.push(fixture(events, fee));
  }
  return cases;
}

function describe(state, actual, expected) {
  if (actual > expected) {
    return state?.['sale.closedLost']
      ? 'Closing the dispute first caused the withdrawal to be skipped.'
      : 'The withdrawal failed to reverse an outstanding sale.';
  }
  if (state?.['sale.refunded']) return 'The withdrawal charged a sale that was already refunded.';
  if (state?.['delivery.seen']) return 'The same withdrawal was delivered twice and debited twice.';
  return 'Two different notifications debited the same sale twice.';
}

// Count a stream as passing only when EVERY prefix matches. Two mistakes
// cancelling each other at the end are still a failure.
function evaluate(cases, patch, disclose) {
  let passed = 0;
  let failure = null;
  for (const { events, feeBps, expected } of cases) {
    const steps = trace(events, feeBps, patch);
    const first = steps.findIndex((step, i) => step.balance !== expected[i]);
    if (first === -1) {
      passed++;
    } else if (disclose && (!failure || first + 1 < failure.events.length)) {
      const { balance: actualCents, state } = steps[first];
      const expectedCents = expected[first];
      failure = {
        // Feedback must not grant the learner a reference to a subsequent test.
        events: events.slice(0, first + 1).map((event) => ({ ...event })),
        actualCents,
        expectedCents,
        feeBps,
        state,
        description: describe(state, actualCents, expectedCents),
      };
    }
  }
  return { passed, failure };
}

export function createChecker(seed = 42) {
  const visible = publicCases();
  const reserved = reservedCases(seed);
  return (patch) => {
    const { passed: publicPassed, failure } = evaluate(visible, patch, true);
    const { passed: reservedPassed } = evaluate(reserved, patch, false);
    return {
      passed: publicPassed + reservedPassed,
      total: visible.length + reserved.length,
      publicPassed,
      publicTotal: visible.length,
      reservedPassed,
      reservedTotal: reserved.length,
      failure,
    };
  };
}
