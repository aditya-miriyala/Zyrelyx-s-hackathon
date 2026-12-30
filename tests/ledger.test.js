import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, decision } from '../docs/core/ledger.js';

const row = {
  status: 'proposed',
  deltaCents: -6001,
  priorCents: -2999,
  paidCents: 13500,
  expectedCents: 4500,
  id: 'P-1',
  name: 'Test',
};
const run = { id: 'A', space: 'S', repair: { accepted: true }, rows: [row] };

test('split preserves cents without charging again for prior adjustments', () => {
  assert.deepEqual(plan(row, 'split').schedule, [-2001, -2000, -2000]);
  assert.equal(plan(row, 'deduct').amountCents, -6001);
  assert.equal(plan(row, 'waive').amountCents, 0);
  assert.equal(plan(row, 'waive').waivedCents, 6001);
});
test('receipts survive a repeated repair and conflicting decision', () => {
  const first = decision(run, row.id, 'deduct');
  const second = decision({ ...run, id: 'B' }, row.id, 'waive', first.entry);
  assert.equal(first.added, true);
  assert.equal(second.added, false);
  assert.deepEqual(first.entry, second.entry);
  assert.equal(first.entry.runId, 'A');
});
test('denies unresolved evidence, stale totals, wrong sign and unverified runs', () => {
  for (const diff of [{ status: 'review' }, { priorCents: null }, { deltaCents: 0 }, { paidCents: 0 }]) {
    assert.throws(() => plan({ ...row, ...diff }, 'deduct'));
  }
  assert.throws(() => plan(row, 'credit'));
  assert.throws(() => decision({ ...run, repair: { accepted: false } }, row.id, 'deduct'));
  assert.throws(() => decision(run, 'not-in-run', 'deduct'));
  const credit = { ...row, priorCents: -10000, deltaCents: 1000 };
  assert.throws(() => plan(credit, 'split'));
  assert.equal(plan(credit, 'credit').amountCents, 1000);
});
