import {
  icon,
  esc,
  btn,
  pill,
  money,
  signed,
  kv,
  subject,
  heading,
  eventName,
  date,
  time,
  statusLabels,
  statusPill,
  showAmount,
  closeButton,
} from './shared.js';
import { resolutions, plan } from '../core/ledger.js';
import { history } from '../core/history.js';
import { trace, broken } from '../core/payout.js';
import { empty } from './repair-view.js';

export const currentStatus = (r, entries) =>
  entries.some((e) => e.payoutId === r.id) ? 'approved' : r.status;

export function filteredRows(rows, entries, filter, query) {
  return rows.filter(
    (row) =>
      (filter === 'all' || currentStatus(row, entries) === filter) &&
      (row.name + ' ' + row.id).toLowerCase().includes(query.trim().toLowerCase()),
  );
}

export function payoutRows({ run, entries, filter, query }) {
  const rows = filteredRows(run.rows, entries, filter, query);
  return rows.length
    ? rows
        .map(
          (row) => `<tr data-row="${row.id}">
    <td><button data-action="detail" data-id="${row.id}">${subject(row)}</button></td>
    <td>${money(row.paidCents)}</td><td>${money(row.expectedCents)}</td>
    <td>${signed(row.priorCents)}</td><td>${showAmount(row.deltaCents)}</td>
    <td>${statusPill(currentStatus(row, entries))}</td>
    <td>${icon('chevron-right', 16)}</td>
  </tr>`,
        )
        .join('')
    : '<tr><td colspan="7" class="no-results">No payouts match this view.</td></tr>';
}

export function payoutsView(state) {
  const { run, entries, filter, query } = state;
  if (!run?.repair.accepted) return empty('payouts');
  const labels = { all: 'All', ...statusLabels };
  const { rows } = run;
  const pending = rows.filter((r) => currentStatus(r, entries) === 'proposed');
  const credits = pending.reduce((s, r) => s + Math.max(0, r.deltaCents), 0);
  const debits = pending.reduce((s, r) => s - Math.min(0, r.deltaCents), 0);
  return (
    heading(
      'HISTORICAL REPLAY',
      'Creator payouts',
      `${rows.length} payouts checked. ${pending.length} corrections await your decision.`,
      btn('export', 'Export evidence', 'download'),
    ) +
    `
    <div class="card stats">
      ${[
        ['Outstanding credits', money(credits), 'mint'],
        ['Outstanding overpayments', money(debits), 'orange'],
        ['Manual review', rows.filter((r) => r.status === 'review').length, ''],
        ['Decisions recorded', entries.length, ''],
      ]
        .map(([label, n, cls]) => `<div><span>${label}</span><strong class="${cls}">${n}</strong></div>`)
        .join('')}
    </div>
    <section class="card data">
      <div class="toolbar">
        <div class="filters">${Object.entries(labels)
          .map(
            ([key, label]) =>
              `<button data-action="filter" data-filter="${key}" aria-pressed="${key === filter}">${label} <span>${filteredRows(rows, entries, key, '').length}</span></button>`,
          )
          .join('')}</div>
        <label class="search">${icon('search', 16)}<input type="search" aria-label="Search creators or payout IDs" value="${esc(query)}" placeholder="Search payouts"></label>
      </div>
      <div class="table-wrap"><table class="payout-table">
      <thead><tr><th>Creator</th><th>Paid</th><th>Expected</th><th>Prior change</th><th>Difference</th><th>Status</th><th></th></tr></thead>
      <tbody id="rows">${payoutRows(state)}</tbody></table></div>
    </section>`
  );
}

export function ledgerView({ run, entries }) {
  if (!run) return empty('ledger');
  return (
    heading(
      'APPEND-ONLY LOG',
      'Correction ledger',
      'Each decision is recorded once per payout in this sandbox.',
      btn('export', 'Export ledger', 'download'),
    ) +
    (entries.length
      ? `<section class="card data">
      <div class="table-wrap"><table>
      <thead><tr><th>Creator</th><th>Recorded</th><th>Resolution</th><th>Planned adjustment</th><th>Schedule</th><th></th></tr></thead>
      <tbody>${entries
        .map(
          (e) => `<tr data-row="${e.payoutId}">
        <td><button data-action="detail" data-id="${e.payoutId}">${subject({ ...e, id: e.payoutId })}</button></td>
        <td>${time(e.createdAt)}</td><td>${resolutions[e.method]}</td><td>${showAmount(e.amountCents)}</td>
        <td>${e.schedule.map(signed).join(' · ') || 'Written off'}</td><td>${icon('chevron-right', 15)}</td>
      </tr>`,
        )
        .join('')}</tbody></table></div></section>
      <div class="next-note card">${icon('shield-check', 21)}<p>No transfers were sent. Repeat approvals return the original receipt.</p></div>`
      : `<section class="card empty"><span>${icon('scroll-text', 30)}</span><h2>No decisions recorded</h2><p>Review a creator’s evidence and approve a correction to create the first entry.</p>
      ${btn('payouts', 'Review payouts ' + icon('arrow-right'), '', 'primary')}</section>`)
  );
}

function timeline(row, patch) {
  const steps = trace(row.events, row.feeBps, patch);
  return `<div class="evidence"><h3>${patch === broken ? 'Original event history' : 'Replayed events'} <span>${row.feeBps / 100}% fee</span></h3>
  ${row.events
    .map(
      (evt, i) => `<div class="event"><span class="index">${i + 1}</span><div>
      <strong>${eventName[evt.type]}${evt.type === 'sale' ? ' · ' + money(evt.grossCents) : ''}</strong>
      <small>${esc(evt.saleId)} · ${esc(evt.product || evt.id)}</small></div>
      <b>${money(steps[i].balance)}</b></div>`,
    )
    .join('')}</div>`;
}

export function sourceView() {
  const row = history[0];
  return `<div class="panel-heading"><h2>Source payout</h2>${closeButton()}</div>
    <div class="panel-body">${subject(row, row.id + ' · ' + date(row.date))}${timeline(row, broken)}
      <div class="inset problem"><strong>${icon('circle-alert', 17)} Withdrawal ignored</strong><p>The $90 from Studio Presets stayed in the balance. Only the $45 earned from Texture Pack should remain.</p></div></div>`;
}

export function planView(row, method) {
  if (!method) return '<span>Choose how to handle the overpayment.</span>';
  const p = plan(row, method);
  return p.waivedCents
    ? `Waive ${money(p.waivedCents)}. No deduction.`
    : `Next ${p.schedule.length > 1 ? 'three payouts' : 'payout'} · ${p.schedule.map(signed).join(' / ')}`;
}

function review(row, entry, method, retried) {
  if (entry) {
    return `<section class="inset success receipt">
      <strong>${icon('circle-check')} ${retried ? 'Duplicate prevented' : 'Decision recorded'}</strong>
      <p>${retried ? 'This payout already has a receipt. No new entry was added.' : esc(resolutions[entry.method]) + '. ' + planView(row, entry.method)}</p>
      <span class="fine">${row.id} · ${time(entry.createdAt)} · 1 ledger entry</span>
      <div class="controls">${btn('retry', 'Approve again', 'repeat-2') + btn('ledger', 'View ledger', 'scroll-text')}</div>
    </section>`;
  }
  if (row.status !== 'proposed') return '';
  const credit = row.deltaCents > 0;
  return `<div class="resolution">
    <label for="resolution">${credit ? 'Credit owed' : 'Resolve overpayment'}</label>
    ${
      credit
        ? ''
        : `<select id="resolution"><option value="">Select a resolution</option>${[
            'deduct',
            'split',
            'waive',
          ]
            .map(
              (key) =>
                `<option value="${key}" ${method === key ? 'selected' : ''}>${resolutions[key]}</option>`,
            )
            .join('')}</select>`
    }
    <div id="plan">${planView(row, method)}</div>
    ${btn('approve', credit ? 'Approve credit' : 'Approve resolution', 'check', 'primary', method ? '' : 'disabled')}
    <small>Records a sandbox entry only. No money moves.</small>
  </div>`;
}

export function detailView({ run, entries, detail, method, retried }) {
  const row = run.rows.find((r) => r.id === detail);
  const entry = entries.find((e) => e.payoutId === detail);
  const status = currentStatus(row, entries);
  const verdict = status === 'review' ? 'Manual review' : 'Leave alone';
  return `<div class="panel-heading"><h2>${icon('receipt-text', 19)} Payout review</h2>${closeButton()}</div>
    <div class="panel-body">
      <div class="row-top">${subject(row, row.id + ' · ' + date(row.date))}${statusPill(status)}</div>
      <div class="calculation">
        ${kv('Paid to creator', money(row.paidCents))}${kv('Expected payout', money(row.expectedCents))}
        ${kv('Prior adjustments', row.priorCents === null ? 'Unknown' : signed(row.priorCents))}
        ${kv(entry ? 'Original difference' : 'Outstanding difference', showAmount(row.deltaCents))}
      </div>
      <p class="reason">${esc(row.reason)}</p>
      ${entry ? review(row, entry, method, retried) : ''}
      ${
        row.note || row.adjustments?.length
          ? `<section class="support"><h3>Support evidence</h3>
        ${row.note ? `<q>${esc(row.note)}</q>` : ''}
        ${row.adjustments?.map((item) => kv(esc(item.id) + ' · ' + esc(item.saleId), signed(item.cents))).join('') || ''}
        ${row.noteMatch ? `<p class="${row.noteMatch.verified ? 'mint' : 'orange'}">${icon(row.noteMatch.verified ? 'check-check' : 'circle-alert', 15)}${esc(row.noteMatch.reason)}</p>` : ''}
      </section>`
          : ''
      }
      ${timeline(row, run.repair.patch)}
      ${row.message && !entry ? `<details class="message"><summary>Creator message draft</summary><p>${esc(row.message)}</p>${btn('copy', 'Copy draft', 'copy', 'text-btn')}</details>` : ''}
      ${!entry ? review(row, null, method, false) : ''}
      ${['review', 'unchanged'].includes(status) ? `<div class="closed">${icon('lock-keyhole', 15)} ${verdict} · No adjustment proposed</div>` : ''}
    </div>`;
}
