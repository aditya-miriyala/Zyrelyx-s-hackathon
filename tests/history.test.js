import test from 'node:test';
import assert from 'node:assert/strict';
import { history, scan } from '../docs/core/history.js';
import { repair } from '../docs/core/repair.js';
import { broken } from '../docs/core/payout.js';
import { answers } from './fixtures/history.js';

const { patch } = repair();
const [maya, noah] = history;

function assertReview(row) {
  assert.equal(row.status, 'review');
  assert.equal(row.deltaCents, null);
  assert.equal(row.message, null);
  assert.ok(row.reason);
}

test('verified replay agrees with 24 independent answers, including all seven leave-alone cases', () => {
  const original = structuredClone(history);
  const rows = scan(patch);
  assert.deepEqual(history, original);
  assert.equal(rows.length, 24);
  const actual = Object.fromEntries(
    rows.map((row) => [row.id, [row.status, row.expectedCents, row.priorCents, row.deltaCents]]),
  );
  assert.deepEqual(actual, answers);
  assert.equal(rows.filter((row) => row.status === 'unchanged').length, 7);
  assert.equal(rows.filter((row) => row.status === 'review').length, 6);
  for (const row of rows) {
    if (row.status === 'review') assertReview(row);
    if (row.status === 'unchanged') assert.equal(row.message, null);
    if (row.status === 'proposed') {
      assert.equal(row.originalCents, row.paidCents);
      assert.equal(row.expectedCents, row.paidCents + row.priorCents + row.deltaCents);
      assert.ok(row.message.includes(row.id));
      assert.ok(row.message.includes('$' + (Math.abs(row.deltaCents) / 100).toFixed(2)));
    }
  }
});

test('credits and debits retain their direction and are never netted across creators', () => {
  const rows = scan(patch);
  const proposed = rows.filter((row) => row.status === 'proposed');
  const sum = (rows) => rows.reduce((total, row) => total + row.deltaCents, 0);
  assert.equal(proposed.length, 11);
  assert.equal(sum(proposed.filter((row) => row.deltaCents > 0)), 12960);
  assert.equal(sum(proposed.filter((row) => row.deltaCents < 0)), -55098);
  assert.match(rows[3].message, /credit of \$10\.00/);
  assert.match(rows[2].message, /\$30\.00.*\$60\.00/);
});

test('ledger changes alter the proposal while the same note cannot set an amount', () => {
  const edited = structuredClone(noah);
  edited.adjustments[0].cents = -125;
  const [row] = scan(patch, [edited]);
  assert.equal(row.deltaCents, -8875);
  assert.equal(row.noteMatch.verified, true);
  assert.equal(row.noteMatch.saleId, 'S-2082');
  assert.equal(row.noteMatch.action, 'debit');
  assert.match(row.message, /\$88\.75/);
});

test('text links by product or sale ID require one unambiguous, corroborated direction', () => {
  const withNote = (note) => scan(patch, [{ ...noah, note }])[0];
  for (const note of [
    'Posted a manual debit on S-2082.',
    'Manually took the money back for Analog Dawn.',
  ]) {
    assert.equal(withNote(note).noteMatch.verified, true);
  }
  for (const note of [
    'Please apply a manual debit for Analog Dawn.',
    'Did not apply a manual debit for Analog Dawn.',
    'I took the money back manually.',
    'I took the money back manually for S-9999.',
    'I took the money back manually for S-2082 and S-2083.',
    'S-2083 was debited for Analog Dawn by hand.',
    'I took the money back manually for Analog Dawns.',
    'Posted a credit on Analog Dawn.',
    'Posted a manual debit of $200 for Analog Dawn.',
    'S-2082 was handled.',
    '',
  ])
    assertReview(withNote(note));
});

test('missing, duplicate, mismatched and non-integer journal entries stop a proposal', () => {
  const debit = noah.adjustments[0];
  for (const adjustments of [
    null,
    [debit, debit],
    [{ ...debit, saleId: 'S-unknown' }],
    [{ ...debit, saleId: 'S-2083' }],
    [{ ...debit, cents: -50.1 }],
    [{ ...debit, cents: '-50' }],
    [{ ...debit, cents: true }],
  ])
    assertReview(scan(patch, [{ ...noah, adjustments, note: null }])[0]);
});

test('invalid events and unexplained receipts are isolated without halting other histories', () => {
  const sale = maya.events[0];
  for (const changes of [
    { events: null },
    { events: [] },
    { events: [null] },
    { events: [...maya.events, { ...sale, grossCents: 42 }] },
    { events: maya.events.slice(1) },
    { feeBps: 10001 },
    { paidCents: 13000 },
    { paidCents: 13500.1 },
    { paidCents: null },
  ]) {
    const [bad, good] = scan(patch, [{ ...maya, ...changes }, noah]);
    assertReview(bad);
    assert.equal(good.status, 'unchanged');
  }
  assert.throws(() => scan(patch, [maya, maya]), /Duplicate payout/);
});

test('missing patches and discrepancies with the independent oracle block adjustments', () => {
  assert.throws(() => scan(null), /accepted patch/);
  assert.throws(() => scan(['arbitrary']), SyntaxError);
  assertReview(scan(broken, [maya])[0]);
  assertReview(scan([], [history[8]])[0]); // Unconditional withdrawals charge the same sale repeatedly.
});

test('shared sales, event IDs or adjustment IDs block every overlapping payout before replay', () => {
  const duplicate = { ...maya, id: 'PAY-COPY' };
  const sharedSale = {
    ...duplicate,
    events: maya.events.map((event) => ({ ...event, id: 'new-' + event.id })),
  };
  const sharedEvent = structuredClone(noah);
  sharedEvent.events[0].id = maya.events[0].id;
  const sharedAdjustment = structuredClone(history[2]);
  sharedAdjustment.adjustments[0].id = noah.adjustments[0].id;
  const misfiled = structuredClone(noah);
  misfiled.adjustments[0].saleId = maya.events[0].saleId;
  for (const pair of [
    [maya, duplicate],
    [sharedSale, maya],
    [maya, sharedEvent],
    [noah, sharedAdjustment],
    [maya, misfiled],
  ]) {
    const [first, second, other] = scan(patch, [...pair, history[3]]);
    assertReview(first);
    assertReview(second);
    assert.equal(other.deltaCents, 1000);
  }
});

test('a zero delta does not excuse a receipt the original code cannot reproduce', () => {
  const inconsistent = structuredClone(noah);
  inconsistent.paidCents = 10500;
  inconsistent.adjustments[0].cents = -6000;
  const [row] = scan(patch, [inconsistent]);
  assertReview(row);
  assert.equal(row.originalCents, 13500);
});

test('matching totals cannot use an unrelated refund or offset errors on two different sales', () => {
  const row = structuredClone(maya);
  const [first, second] = row.events;
  row.events.push({ id: 'refund', type: 'refund', saleId: second.saleId });
  row.paidCents = 9000;
  row.adjustments.push({ id: 'a', saleId: second.saleId, cents: -9000 });
  assertReview(scan(patch, [row])[0]);

  row.events.pop();
  row.events.push(
    { id: 'lost', type: 'lost', saleId: second.saleId },
    { id: 'withdraw', type: 'withdrawal', saleId: second.saleId },
  );
  row.paidCents = 13500;
  row.adjustments[0] = { id: 'a', saleId: first.saleId, cents: -13500 };
  assertReview(scan(patch, [row])[0]);
  row.adjustments[0].cents = -9000;
  row.adjustments.push({ id: 'b', saleId: second.saleId, cents: -4500 });
  assert.equal(scan(patch, [row])[0].status, 'unchanged');
});

test('requests, cancellations and corrections to a note never prove a posted debit', () => {
  for (const note of [
    'Canceled manual debit for Analog Dawn.',
    'Requested a manual debit for Analog Dawn.',
    'Proposed a manual debit for Analog Dawn.',
    'Undo the posted manual debit for Analog Dawn.',
    'The posted manual debit for Analog Dawn was an error.',
    'Cancelled the posted manual debit for Analog Dawn.',
  ]) {
    const [row] = scan(patch, [{ ...noah, note }]);
    assertReview(row);
    assert.equal(row.noteMatch.action, 'uncertain');
    assert.equal(row.noteMatch.verified, false);
  }
});

test('invalid identities are isolated without drafting messages or inventing recipients', () => {
  for (const value of [null, undefined, ' ', 42, false]) {
    for (const key of ['id', 'name']) {
      const [bad, absent, valid] = scan(patch, [{ ...maya, [key]: value }, null, noah]);
      assertReview(bad);
      assertReview(absent);
      assert.equal(valid.status, 'unchanged');
    }
  }
});
