import test from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../docs/core/agent.js';
import { createChecker } from '../docs/core/checker.js';
import { broken, formatGuard } from '../docs/core/payout.js';
import { checkGuard, features, payout, repair } from '../docs/core/repair.js';

const sale = { id: 'capture', type: 'sale', saleId: 'A', grossCents: 10_000 };
const other = { id: 'capture-b', type: 'sale', saleId: 'B', grossCents: 5_000 };
const loss = { id: 'closure', type: 'lost', saleId: 'A' };
const debit = { id: 'withdrawal', type: 'withdrawal', saleId: 'A' };
const refund = { id: 'refund', type: 'refund', saleId: 'A' };

test('the original incident drives a real rejection, refinement and accepted replay', () => {
  const { baseline, attempts, accepted, patch, elapsedMs } = repair();
  const incident = [sale, other, loss, debit];
  assert.equal(payout(incident, 1000, baseline.patch), 13_500);
  assert.deepEqual(
    baseline.failure.events.map((e) => e.type),
    ['sale', 'lost', 'withdrawal'],
  );
  assert.equal(attempts.length, 2);
  const [naive, refined] = attempts;
  assert.equal(naive.code, 'true');
  assert.equal(payout(incident, 1000, naive.patch), 4500);
  assert.equal(naive.accepted, false);
  const witness = naive.failure;
  assert.equal(witness.events.length, 3);
  assert.equal(witness.events[1].id, witness.events[2].id);
  assert.equal(witness.expectedCents, 0);
  assert.equal(witness.actualCents, -9000);
  assert.equal(payout(witness.events, witness.feeBps, naive.patch), witness.actualCents);
  assert.equal(payout(witness.events, witness.feeBps, patch), witness.expectedCents);
  assert.equal(refined.examples, 2);
  assert.ok(refined.examined > naive.examined);
  assert.equal(refined.code, '!sale.reversed');
  assert.equal(refined.passed, refined.total);
  assert.equal(refined.reservedPassed, refined.reservedTotal);
  assert.equal(refined.failure, null);
  assert.ok(accepted && elapsedMs >= 0);
  assert.equal(payout(incident, 1000, structuredClone(patch)), 4500);
});

test('a limited repair budget releases no patch on failure', () => {
  for (const maxAttempts of [0, 1]) {
    const result = repair({ maxAttempts });
    assert.equal(result.attempts.length, maxAttempts);
    assert.equal(result.accepted, false);
    assert.equal(result.patch, null);
    assert.throws(() => payout([sale], 1000, result.patch));
  }
  for (const limit of [-1, 1.5, 11, NaN]) assert.throws(() => repair({ maxAttempts: limit }));
  for (const seed of [-1, 1.5, 2 ** 32, NaN, '1']) assert.throws(() => repair({ seed }));
});

test('seeds vary reserved cases; a cross-sale mutant never passes on visible tests alone', () => {
  const check = createChecker();
  check(broken).failure.events[0].grossCents = 0;
  assert.deepEqual(check(broken), createChecker()(broken), 'feedback is detached from test inputs');
  const scores = new Set();
  for (const seed of [0, 1, 42, 98, 0xffffffff]) {
    const trial = checkGuard('!batch.reversed', seed);
    assert.equal(trial.publicPassed, trial.publicTotal);
    assert.equal(trial.accepted, false);
    assert.ok(trial.reservedPassed < trial.reservedTotal);
    assert.equal(trial.failure, null, 'held-out witnesses must not be disclosed');
    assert.deepEqual(checkGuard('!batch.reversed', seed), trial);
    const result = repair({ seed });
    scores.add(result.baseline.reservedPassed);
    assert.ok(result.accepted);
  }
  assert.ok(scores.size > 1);
});

test('the learner derives a different rule when the observed labels change', () => {
  const agent = createAgent(broken);
  const error = (state, debitNeeded) => ({
    state: Object.fromEntries(features.map((f) => [f, state.includes(f)])),
    expectedCents: 10,
    actualCents: debitNeeded ? 20 : 0,
  });
  // An artificial target: debit iff lost and never previously delivered.
  assert.equal(formatGuard(agent.propose(error([], false)).patch), 'false');
  const lost = ['sale.closedLost'];
  assert.equal(formatGuard(agent.propose(error(lost, true)).patch), 'sale.closedLost');
  const proposal = agent.propose(error([...lost, 'delivery.seen'], false));
  assert.deepEqual(new Set(proposal.patch), new Set(['sale.closedLost', '!delivery.seen']));
  assert.equal(agent.propose(error(lost, false)), null, 'inconsistent labels have no solution');
});

test('dupes, retries, refunds and reordered notifications debit each sale only once', () => {
  const { patch } = repair();
  for (const order of [
    [loss, debit],
    [debit, loss],
    [loss, loss, debit, debit],
    [refund, loss, debit],
    [debit, refund],
    [refund, refund],
    [debit, { ...debit, id: 'retry' }],
  ]) {
    assert.equal(payout([sale, sale, other, ...order], 1000, patch), 4500);
  }
  assert.equal(payout([sale, loss], 1000, patch), 9000);
  assert.equal(payout([sale, other, refund, { ...debit, saleId: 'B' }], 1000, patch), 0);
  assert.equal(payout([{ ...sale, grossCents: 5 }], 1000, patch), 4);
  assert.equal(payout([{ ...sale, grossCents: 1 }], 5000, patch), 0);
  assert.equal(payout([], 0, patch), 0);
});

test('reject inconsistent histories, invalid fees and noninteger money', () => {
  const invalidHistories = [
    [null],
    [debit],
    [{ ...sale, id: '' }],
    [{ ...sale, saleId: '' }],
    [sale, { ...refund, id: sale.id }],
    [sale, { ...sale, grossCents: 1 }],
    [sale, { ...sale, id: 'capture-2', grossCents: 1 }],
    [{ ...sale, type: 'unsupported' }],
  ];
  for (const grossCents of [null, true, '10', 0.5, -20, Infinity, Number.MAX_SAFE_INTEGER]) {
    invalidHistories.push([{ ...sale, grossCents }]);
  }
  for (const events of invalidHistories) assert.throws(() => payout(events, 1000, broken));
  for (const fee of [null, -1, 10_001, 0.5, '50']) assert.throws(() => payout([sale], fee, broken));
});

test('a manual guard is parsed as bounded data and checked like an agent proposal', () => {
  assert.equal(checkGuard(' ! sale.refunded && !sale.withdrawn ').accepted, true);
  assert.equal(checkGuard('!delivery.seen').accepted, false);
  for (const code of [
    'sale.reversed || true',
    'window.location',
    '!sale.refunded && sale.refunded',
    'true && false',
    'sale.constructor',
    '({})',
    '',
    ' '.repeat(257),
    null,
  ])
    assert.throws(() => checkGuard(code));
  for (const patch of [['evil'], ['false', 'sale.closedLost'], [{}], new Array(7), 'true']) {
    assert.throws(() => payout([sale], 1000, patch));
  }
});

// Independent specification of the 16 reachable feature combinations at a
// withdrawal under full-sale reversal semantics. A pristine sale may follow a
// reversal of a DIFFERENT sale. A seen withdrawal requires a local reversal,
// which in turn implies at least one reversal somewhere in this payout.
function truthTable() {
  const rows = [];
  for (const closed of [[], ['sale.closedLost']]) {
    for (const batch of [[], ['batch.reversed']]) {
      rows.push({ active: new Set([...closed, ...batch]), shouldDebit: true });
    }
    for (const seen of [[], ['delivery.seen']]) {
      for (const prior of [['sale.refunded'], ['sale.withdrawn'], ['sale.refunded', 'sale.withdrawn']]) {
        rows.push({
          active: new Set([...closed, ...seen, ...prior, 'sale.reversed', 'batch.reversed']),
          shouldDebit: false,
        });
      }
    }
  }
  return rows;
}

function* conjunctions(index = 0) {
  if (index === features.length) {
    yield [];
    return;
  }
  for (const rest of conjunctions(index + 1)) {
    yield rest;
    yield [features[index], ...rest];
    yield ['!' + features[index], ...rest];
  }
}

test('exhaustive guard audit against an independent truth table (seed 42)', (t) => {
  const check = createChecker(42);
  const states = truthTable();
  assert.equal(states.length, 16);
  let correct = 0;
  let publicRejected = 0;
  let reservedRejected = 0;
  for (const patch of [['false'], ...conjunctions()]) {
    // Direct truth-table evaluation, independent of the runtime interpreter.
    const valid = states.every(
      ({ active, shouldDebit }) =>
        patch.every((literal) => active.has(literal.replace(/^!/, '')) !== literal.startsWith('!')) ===
        shouldDebit,
    );
    const result = check(patch);
    assert.equal(result.passed === result.total, valid, formatGuard(patch));
    if (valid) correct++;
    else if (result.publicPassed < result.publicTotal) publicRejected++;
    else reservedRejected++;
  }
  assert.equal(correct + publicRejected + reservedRejected, 3 ** features.length + 1);
  t.diagnostic(
    `${correct} valid guards accepted. ${publicRejected} rejected by public checks, ${reservedRejected} more by reserved checks. Zero wrong guards accepted.`,
  );
});

test('learns from a custom starting rule but never requests a reserved witness', () => {
  const accepted = repair({ code: '!sale.reversed' });
  assert.equal(accepted.attempts.length, 0);
  assert.ok(accepted.accepted);
  const blocked = repair({ code: '!batch.reversed' });
  assert.equal(blocked.attempts.length, 0);
  assert.equal(blocked.patch, null);
  for (const code of ['false', 'true', '!delivery.seen']) {
    const trial = repair({ code });
    assert.equal(trial.baseline.code, code);
    assert.equal(trial.accepted, true);
  }
});
