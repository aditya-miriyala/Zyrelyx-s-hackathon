import {
  icon,
  esc,
  btn,
  pill,
  money,
  kv,
  eventName,
  heading,
  runButton,
  payoutButton,
  closeButton,
} from './shared.js';
import { features } from '../core/payout.js';
import { history } from '../core/history.js';

const score = (passed, total) => `<b class="${passed === total ? 'mint' : ''}">${passed} / ${total}</b>`;

function verdict(result) {
  const { failure: f } = result;
  return `<div class="verdict">
    <div class="scores">
      <div><small>Visible cases</small>${score(result.publicPassed, result.publicTotal)}</div>
      <div><small>Reserved cases</small>${score(result.reservedPassed, result.reservedTotal)}</div>
      <div><small>Total passed</small>${score(result.passed, result.total)}</div>
    </div>
    <div class="inset ${result.accepted ? 'success' : 'problem'}">
      <strong>${icon(result.accepted ? 'shield-check' : 'circle-alert', 17)}${f ? 'Smallest failing case' : result.accepted ? 'All checks passed' : 'Patch rejected'}</strong>
      <p>${esc(result.reason)}</p>
      ${
        f
          ? `<div class="sequence">${f.events.map((e) => `<span>${eventName[e.type]}${e.type === 'sale' ? ' ' + money(e.grossCents) : ''}</span>`).join(icon('arrow-right', 14))}</div>
      <div class="case-money"><span>Fee <b>${f.feeBps / 100}%</b></span><span>Actual <b class="orange">${money(f.actualCents)}</b></span><span>Expected <b class="mint">${money(f.expectedCents)}</b></span></div>`
          : ''
      }
    </div>
  </div>`;
}

export function empty(page) {
  const details = {
    repair: [
      'Repair log',
      'Run the agent to see each patch, failing case and verification result.',
      'code-xml',
    ],
    payouts: [
      'Payouts',
      `A verified repair is required before replaying the ${history.length} historical payouts.`,
      'wallet',
    ],
    ledger: [
      'Correction ledger',
      'Approved adjustments appear here as new entries. Original payouts stay intact.',
      'scroll-text',
    ],
  }[page];
  return (
    heading('INCIDENT CH-1042', details[0], details[1], '') +
    `<div class="card empty"><span>${icon(details[2], 30)}</span><h2>${page === 'ledger' ? 'No approved corrections' : 'Ready for repair'}</h2><p>Start with the missed withdrawal on Maya Chen’s payout.</p>${runButton()}</div>`
  );
}

export function logView(run, which, busy, playback = false) {
  if (!run)
    return busy
      ? `<section class="card empty"><span class="spin">${icon('loader-circle', 32)}</span><h2>Testing withdrawal rules…</h2><p>Waiting for the independent checker.</p></section>`
      : empty('repair');
  const { repair: r } = run;
  const results = [r.baseline, ...r.attempts].slice(0, playback ? which + 1 : undefined);
  const tracing = playback && which < r.attempts.length;
  const active = results[which] || results.at(-1);
  const next = r.accepted ? payoutButton(run.rows.length) : runButton();
  return (
    heading(
      `<span class="id-label">REPAIR LOG</span>${tracing ? pill('Testing', 'purple') : pill(r.accepted ? 'Verified' : 'Blocked', r.accepted ? 'green' : 'amber')}`,
      tracing
        ? which
          ? 'First patch rejected'
          : 'Bug reproduced'
        : r.accepted
          ? 'Withdrawal rule repaired'
          : 'Repair stopped',
      tracing
        ? `Evaluating the withdrawal condition · ${which} of ${r.maxAttempts} attempts used`
        : `${r.attempts.length} of ${r.maxAttempts} attempts used · ${r.elapsedMs.toFixed(1)} ms in the repair agent · Seed ${r.seed}`,
      playback ? '' : btn('export', 'Export run', 'download') + next,
    ) +
    `
    <section class="log-grid">
      <div class="card log-index">
        <div class="card-title"><h2>${icon('git-branch', 18)} Repair trace</h2>${btn('run', 'Rerun', 'rotate-ccw', 'text-btn')}</div>
        ${results
          .map(
            (
              item,
              i,
            ) => `<button class="trace-step ${i === which ? 'selected' : ''}" data-action="attempt" data-index="${i}" aria-pressed="${i === which}">
          <span class="${item.accepted ? 'mint' : 'orange'}">${icon(item.accepted ? 'circle-check' : 'circle-x', 19)}</span>
          <span><strong>${i ? 'Attempt ' + i : 'Original handler'}</strong><small>${item.accepted ? 'Accepted' : i ? 'Rejected' : 'Bug reproduced'} · ${item.passed}/${item.total} passed</small></span>${icon('chevron-right', 15)}
        </button>`,
          )
          .join('')}
        <div class="log-note"><strong>${icon('lock-keyhole', 15)} Independent checker</strong><p>The learner sees one failing example at a time. Reserved event streams never enter its training data.</p></div>
      </div>
      <article class="card log-result">
        <div class="card-title"><h2>${which ? 'Attempt ' + which : 'Original handler'}</h2>${btn('lab', 'Test a rule', 'flask-conical', 'text-btn')}</div>
        <div class="diff">${which ? `<code class="removed">−  if (${esc(r.baseline.code)})</code>` : ''}
          <code class="${which ? 'added' : 'removed'}">${which ? '+  ' : ''}if (${esc(active.code)})</code>
        </div>
        <p class="explain">${
          which
            ? `The agent learned from ${active.examples} failing ${active.examples === 1 ? 'example' : 'examples'} and examined ${active.examined} candidate ${active.examined === 1 ? 'rule' : 'rules'}.`
            : 'The original code checks the dispute status as well as the reversal flag.'
        }</p>
        ${verdict(active)}
      </article>
    </section>
    ${
      r.accepted
        ? `<div class="card next-note">${icon('layers', 22)}<div><strong>Replay complete</strong><p>${run.rows.filter((row) => row.status === 'proposed').length} proposed corrections across ${run.rows.length} historical payouts. Decisions are recorded separately in the ledger.</p></div>
      ${btn('payouts', 'View payouts ' + icon('arrow-right'), '', 'text-btn')}</div>`
        : ''
    }`
  );
}

export function labView() {
  return `<div class="panel-heading"><h2>${icon('flask-conical', 20)} Test a withdrawal rule</h2>${closeButton()}</div>
    <div class="panel-body lab"><p>When should a withdrawal debit the sale? Try a rule against both test sets. This experiment never changes the saved repair.</p>
      <label for="guard">Withdrawal condition</label>
      <div class="guard-edit"><input id="guard" value="!batch.reversed" maxlength="256" spellcheck="false" autocomplete="off">
        ${btn('check', 'Check rule', 'play', 'primary')}</div>
      <div class="examples">${['true', '!delivery.seen', '!batch.reversed', '!sale.reversed'].map((value) => btn('sample', value, '', 'mono-chip', `data-code="${value}"`)).join('')}</div>
      <details><summary>Allowed syntax</summary>
        <p>Use true, false, or combine features with <code>&amp;&amp;</code>. Prefix with <code>!</code> to negate a feature. Each can occur once.</p><code>${features.join(' · ')}</code>
      </details>
      <div id="lab-result" aria-live="polite"></div>
      <div id="try-agent">${btn('experiment', 'Try automatic repair', 'wand-sparkles', 'text-btn')}</div>
      <div id="experiment" aria-live="polite"></div></div>`;
}
export function showVerdict(result) {
  return `<div class="lab-result"><div class="card-title"><code>${esc(result.code)}</code>${pill(result.accepted ? 'Passed' : 'Rejected', result.accepted ? 'green' : 'amber')}</div>${verdict(result)}</div>`;
}
