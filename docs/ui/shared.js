import { icon } from './icons.js';
export { icon };
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const money = (n) =>
  n == null ? 'Unknown' : (n < 0 ? '−' : '') + '$' + (Math.abs(n) / 100).toFixed(2);
export const signed = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + money(n));
export const date = (iso) =>
  new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
export const time = (iso) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const btn = (action, label, shape = '', cls = '', attrs = '') =>
  `<button type="button" data-action="${action}" class="btn ${cls}" ${attrs}>${shape ? icon(shape) : ''}${label}</button>`;
export const tiny = (action, label, shape) =>
  btn(action, '', shape, 'tiny', `title="${label}" aria-label="${label}"`);
export const pill = (text, color = '', glyph = '') =>
  `<span class="pill ${color}">${glyph ? icon(glyph, 14) : '<i></i>'}${esc(text)}</span>`;
export const subject = (row, caption = row.id) => {
  const initials = String(row.name || 'Unknown creator')
    .split(' ')
    .map((s) => s[0])
    .join('');
  const avatar =
    row.id === 'PAY-1042'
      ? '<img class="avatar" src="./assets/maya.svg" alt="">'
      : `<span class="avatar tint${Number(row.id.slice(-2)) % 5}">${esc(initials)}</span>`;
  return `<span class="subject">${avatar}<span><strong>${esc(row.name)}</strong><small>${esc(caption)}</small></span></span>`;
};
export const payoutButton = (n) =>
  btn('payouts', `Review ${n} payouts ${icon('arrow-right')}`, '', 'primary');
export const runButton = () => btn('run', 'Run repair', 'play', 'primary run');
export const eventName = {
  sale: 'Sale',
  lost: 'Dispute lost',
  withdrawal: 'Funds withdrawn',
  refund: 'Refund',
};
export function heading(eyebrow, title, description, controls) {
  return `<section class="heading">
    <div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${description}</p></div>
    <div class="controls">${controls}</div>
  </section>`;
}
export const statusLabels = {
  proposed: 'Needs correction',
  unchanged: 'Leave alone',
  review: 'Manual review',
  approved: 'Approved',
};
export const statusPill = (status) =>
  pill(
    statusLabels[status],
    { proposed: 'purple', review: 'amber', approved: 'green', unchanged: 'neutral' }[status],
  );
export const kv = (label, value, cls = '') =>
  `<div class="kv"><span>${label}</span><b class="${cls}">${value}</b></div>`;
export const showAmount = (cents) =>
  `<span class="${cents > 0 ? 'mint' : cents < 0 ? 'orange' : ''}">${signed(cents)}</span>`;
export const closeButton = () => tiny('close', 'Close', 'x');
