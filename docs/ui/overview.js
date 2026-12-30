import {
  icon,
  esc,
  btn,
  pill,
  money,
  kv,
  tiny,
  heading,
  subject,
  runButton,
  payoutButton,
} from './shared.js';
import { history } from '../core/history.js';
import { trace, broken, formatGuard } from '../core/payout.js';

const example = history[0];
const observed = trace(example.events, example.feeBps, broken).map((step) => step.balance);
// Incident report: the second, undisputed sale is the only payable one.
const expected =
  example.events[1].grossCents - Math.round((example.events[1].grossCents * example.feeBps) / 10000);
const gap = example.paidCents - expected;
const labels = ['First sale', 'Second sale', 'Dispute lost', 'Withdrawal'];
const explain = [
  'The $100 sale adds $90 after the 10% platform fee.',
  'A second sale adds $45, bringing the balance to $135.',
  'The dispute closes first. Its status changes, but no money has moved yet.',
  'The $90 withdrawal arrives. The closed dispute causes the handler to skip it.',
];
export function focusEvent(i) {
  return `<span class="event-count">0${i + 1} / 04</span><span>${explain[i]}</span>`;
}

function graph() {
  const y = (n) => 175 - n / 100;
  const x = [111, 268, 425, 582];
  const [a, b, c, d] = observed.map(y);
  const end = y(expected);
  const start = `M 47 175 H 66 C 95 175, 82 ${a}, 111 ${a} H 218 C 244 ${a}, 240 ${b}, 268 ${b} H 425`;
  const original = `${start} H 707`;
  const drop = `H 520 C 550 ${c}, 546 ${end}, 582 ${end} H 707`;
  const dots = (cx, cy, color) => `<circle cx="${cx}" cy="${cy}" r="9" fill="${color}" opacity=".14"/>
    <circle cx="${cx}" cy="${cy}" r="4.7" fill="#181920" stroke="${color}" stroke-width="2.7"/>`;
  return `<div class="graph"><svg viewBox="0 0 730 198" role="img" aria-label="The balance rises to $90, then $135. The lost dispute should reduce it to $45, but the code pays $135.">
    <defs>
      <linearGradient id="shade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#9472ff" stop-opacity=".28"/><stop offset="1" stop-color="#8660ff" stop-opacity=".015"/></linearGradient>
      <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(34)">
        <rect width="7" height="7" fill="#ffb769" opacity=".04"/><path d="M0 0V7" stroke="#ffb769" opacity=".39" stroke-width="2"/>
      </pattern>
    </defs>
    ${[0, 4500, 9000, 13500].map((n) => `<text class="axis" x="0" y="${y(n) + 4}">$${n / 100}</text><path d="M47 ${y(n)}H707" class="gridline"/>`).join('')}
    <path d="${start} ${drop} V175 H47Z" fill="url(#shade)"/>
    <path d="M520 ${d} ${drop} V${d}Z" fill="url(#hatch)"/>
    ${x.map((cx, i) => `<path d="M${cx} ${y(observed[i])}V175" class="gridline vertical"/>`).join('')}
    <path d="${original}" class="graph-line" stroke="#a28bff"/>
    <path d="M520 ${d} ${drop}" class="graph-line" stroke="#50dcbc" stroke-dasharray="6 6"/>
    ${observed.map((n, i) => dots(x[i], y(n), '#b5a2ff')).join('')}
    ${dots(582, end, '#59dfb7')}
    <g class="gap-callout"><rect x="594" y="71" width="101" height="28" rx="6" fill="#382920" stroke="#805534"/>
      <text x="644.5" y="89.5" text-anchor="middle" fill="#ffbf78">$90 gap</text></g>
    </svg>
    <div class="graph-events">${labels.map((label, i) => `<button data-action="event" data-step="${i}" aria-pressed="${i === 3}">${label}</button>`).join('')}</div></div>`;
}

function source(patched) {
  const guard = patched || formatGuard(broken);
  const lines = [
    '<em>function</em> <strong>onWithdrawal</strong>(sale) {',
    `  <em>if</em> (${esc(guard)}) {`,
    '    <strong>debit</strong>(sale.netCents)',
    '    sale.reversed = <em>true</em>',
    '  }',
    '}',
  ];
  return `<article class="card code-card">
    <div class="card-title"><h2>${icon('code-xml', 19)} Withdrawal handler</h2>${btn('lab', 'Test a rule', 'flask-conical', 'text-btn')}</div>
    <div class="code-body" aria-label="Simplified withdrawal handler">${lines
      .map(
        (line, i) =>
          `<div class="code-line ${i === 1 ? (patched ? 'fixed' : 'issue') : ''}"><span>${i + 1}</span><code>${line}</code></div>`,
      )
      .join('')}</div>
    <div class="code-tip ${patched ? 'mint' : 'orange'}">${icon(patched ? 'circle-check' : 'triangle-alert', 16)}
      ${patched ? 'The verified rule blocks repeated reversals.' : 'The handler skips withdrawals on closed disputes.'}
    </div>
  </article>`;
}

function workflow(run, entries) {
  const ready = run?.repair.accepted;
  const count = run?.rows.filter((r) => r.status === 'proposed').length;
  const steps = [
    [
      'code-xml',
      'Repair the code',
      ready
        ? `${run.repair.attempts.at(-1).passed} checks passed after ${run.repair.attempts.length} attempts.`
        : 'Find a rule that passes the independent checks.',
      ready ? 'repair' : 'run',
      ready,
    ],
    [
      'layers',
      'Replay past payouts',
      ready
        ? `${run.rows.length} creator payouts checked against the repair.`
        : `Check ${history.length} creator payouts for discrepancies.`,
      'payouts',
      ready,
    ],
    [
      'shield-check',
      'Review corrections',
      ready
        ? `${entries.length} of ${count} decisions recorded in this sandbox.`
        : 'Approve each adjustment with its evidence.',
      'payouts',
      ready && entries.length === count,
    ],
  ];
  return `<article class="card pipeline"><div class="card-title"><h2>${icon('workflow', 19)} Repair workflow</h2>
    <span class="soft">${steps.filter((s) => s[4]).length} / 3 steps</span></div>
    <div class="steps">${steps
      .map(
        (
          [glyph, label, hint, action, done],
          i,
        ) => `<button data-action="${action}" class="step ${done ? 'done' : i === 0 || ready ? 'next' : ''}" ${i && !ready ? 'disabled' : ''}>
      <span class="step-icon">${icon(done ? 'check' : glyph, 18)}</span><span><strong>${label}</strong><small>${hint}</small></span>
      ${icon(i && !ready ? 'lock-keyhole' : 'chevron-right', 15)}</button>`,
      )
      .join('')}
    </div>
  </article>`;
}

export function overview(run, entries) {
  const ready = run?.repair.accepted;
  const eyebrow = `<span class="id-label">INCIDENT CH-1042</span> ${ready ? pill('Code verified', 'green') : pill('Open', 'amber')}`;
  return (
    heading(
      eyebrow,
      'Missed dispute withdrawal',
      'The dispute closed before the withdrawal arrived. The payout still included both sales.',
      btn('tour', 'Watch demo', 'circle-play') + (ready ? payoutButton(run.rows.length) : runButton()),
    ) +
    `<section class="card incident">
      <div class="chart">
        <div class="chart-title"><h2>Balance replay</h2>
        <div class="legend"><span>Paid</span><span>Expected</span></div></div>
        ${graph()}
        <div class="event-tip" id="event-tip" aria-live="polite">${focusEvent(3)}</div>
      </div>
      <div class="breakdown">
        <div class="card-title"><h2>Payout details</h2>${tiny('evidence', 'View source events', 'arrow-up-right')}</div>
        ${subject(example, example.id + '  ·  10% fee')}
        <div class="numbers">
          ${kv('Paid to creator', money(example.paidCents))}
          ${kv('Expected payout', money(expected), 'mint')}
        </div>
        <div class="gap-total"><span>Overpayment</span><strong>${money(gap)}</strong></div>
      </div>
    </section>
    <section class="split">${source(ready ? run.repair.attempts.at(-1).code : null)}${workflow(run, entries)}</section>`
  );
}
