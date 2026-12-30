// Run the same functions as the browser worker. The answer key is only used
// for scoring after the repair and replay have returned.
import { scan } from '../docs/core/history.js';
import { repair } from '../docs/core/repair.js';
import { answers } from '../tests/fixtures/history.js';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = (cents) => usd.format(cents / 100);
const seed = Number(process.argv[2] ?? 42);
const start = performance.now();
const run = repair({ seed });
const rows = run.accepted ? scan(run.patch) : [];
const elapsedMs = performance.now() - start;

console.log(`ContractHeal · synthetic payouts · seed ${run.seed} · Node ${process.version}`);
for (const [index, step] of [run.baseline, ...run.attempts].entries()) {
  const label = index ? 'Attempt ' + index : 'Original';
  console.log(
    `${label}  ${step.code}   ${step.passed}/${step.total} checks passed (${step.reservedPassed}/${step.reservedTotal} reserved)`,
  );
  if (step.failure) {
    const { events, actualCents, expectedCents } = step.failure;
    console.log(
      `  ${events.map((e) => e.type).join(' → ')}   ${money(actualCents)} instead of ${money(expectedCents)}`,
    );
  }
}
const accepted = run.attempts.filter((step) => step.accepted).length;
console.log(`Agent proposals accepted: ${accepted}/${run.attempts.length} (limit ${run.maxAttempts})`);

if (!run.accepted) {
  console.error('Repair failed. History replay was skipped.');
  process.exitCode = 1;
} else {
  const expected = Object.entries(answers);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const correct = expected.filter(([id, [status, entitlement, prior, delta]]) => {
    const row = byId.get(id);
    return (
      row?.status === status &&
      row.expectedCents === entitlement &&
      row.priorCents === prior &&
      row.deltaCents === delta
    );
  });
  const proposals = rows.filter((row) => row.status === 'proposed');
  console.log(`History matches, including cents: ${correct.length}/${expected.length}`);
  for (const status of ['unchanged', 'review']) {
    const excluded = expected.filter(([, [label]]) => label === status);
    const errors = excluded.filter(([id]) => byId.get(id)?.status === 'proposed');
    console.log(`False proposals on ${status} cases: ${errors.length}/${excluded.length}`);
  }
  for (const [label, sign] of [
    ['Credits', 1],
    ['Debits', -1],
  ]) {
    const group = proposals.filter((row) => Math.sign(row.deltaCents) === sign);
    const cents = group.reduce((sum, row) => sum + Math.abs(row.deltaCents), 0);
    console.log(`${label} awaiting approval: ${group.length} totaling ${money(cents)}`);
  }
  if (correct.length !== expected.length || rows.length !== expected.length) process.exitCode = 1;
}

console.log(
  `Repair and replay: ${elapsedMs.toFixed(2)} ms on this machine · local execution · $0 external API cost`,
);
