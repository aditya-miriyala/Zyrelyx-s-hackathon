import { decision, openLedger } from './core/ledger.js';
import { btn, tiny, icon, time, date, esc } from './ui/shared.js';
import { overview, focusEvent } from './ui/overview.js';
import { labView, logView, showVerdict } from './ui/repair-view.js';
import { ledgerView, payoutsView, payoutRows, detailView, sourceView, planView } from './ui/payouts.js';

const $ = (selector) => document.querySelector(selector);
const dialog = $('#dialog');
const pages = {
  overview: ['Overview', 'layout-dashboard'],
  repair: ['Repair log', 'code-xml'],
  payouts: ['Payouts', 'wallet'],
  ledger: ['Ledger', 'scroll-text'],
};
const initial = () => ({
  page: 'overview',
  filter: 'all',
  query: '',
  detail: null,
  run: null,
  entries: [],
  space: 'default',
  method: '',
  retried: false,
  attempt: 0,
  busy: false,
});
let state = initial();
let store,
  runs = [],
  noticeTimeout,
  tour = null,
  writing = false;

function notice(text) {
  const target = dialog.open && !tour ? dialog.querySelector('.alert') : $('#notice');
  clearTimeout(noticeTimeout);
  target.textContent = text;
  target.hidden = false;
  noticeTimeout = setTimeout(() => {
    target.textContent = '';
  }, 4000);
}

function runWorker(data) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./core/worker.js', import.meta.url), { type: 'module' });
    const finish = (error, result) => {
      clearTimeout(timeout);
      worker.terminate();
      if (error) reject(new Error(error));
      else resolve(result);
    };
    const timeout = setTimeout(() => finish('Checker timed out. No repair was applied.'), 8000);
    worker.onerror = () => finish('Worker could not start. Check that the app is served over HTTP.');
    worker.onmessage = ({ data }) => finish(data.error, data.result);
    worker.postMessage(data);
  });
}

async function reloadStore() {
  const snapshot = await store.snapshot();
  const selected = snapshot.current;
  runs = snapshot.runs.sort((a, b) => b.started.localeCompare(a.started));
  state.space = selected?.space || 'default';
  state.run = runs.find((r) => r.id === selected?.id) || null;
  state.entries = snapshot.entries
    .filter((e) => e.space === state.space)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  state.attempt = state.run?.repair.attempts.length || 0;
}

const header = () => `<div class="wrap topbar">
  <button class="brand" data-action="overview"><img src="./assets/mark.svg" alt="">ContractHeal</button>
  <nav aria-label="Workspace">${Object.entries(pages)
    .map(
      ([key, [name, glyph]]) =>
        `<button data-action="${key}" ${state.page === key ? 'aria-current="page"' : ''}>${icon(glyph, 16)}${name}</button>`,
    )
    .join('')}</nav>
  <div class="utilities">
    <span class="sandbox">${icon('flask-conical', 15)} Synthetic data</span>
    ${tiny('history', 'Saved runs', 'history')}
    ${tiny('reset', 'New sandbox', 'rotate-ccw')}
  </div>
</div>`;

function render() {
  const { page, run, attempt, busy, entries } = state;
  $('#header').innerHTML = header();
  const views = {
    overview: () => overview(tour ? null : run, entries),
    repair: () => logView(run, attempt, busy, Boolean(tour)),
    payouts: () => payoutsView(state),
    ledger: () => ledgerView(state),
  };
  $('#main').innerHTML = views[page]();
  $('#footer').innerHTML =
    `<span>${icon('lock-keyhole', 14)} Local sandbox · Synthetic payouts only</span>
    <a href="https://github.com/aditya-miriyala/Zyrelyx-s-hackathon" target="_blank" rel="noopener">View source ${icon('arrow-up-right', 15)}</a>`;
  document.title = pages[page][0] + ' · ContractHeal';
  if (busy) document.querySelectorAll('button').forEach((b) => (b.disabled = true));
}

function close() {
  if (dialog.open) dialog.close();
  state.detail = null;
  document.body.classList.remove('panel-open');
}
function go(page) {
  close();
  state.page = page;
  state.query = '';
  state.filter = 'all';
  render();
  window.scrollTo(0, 0);
}
function panel(content, mode = '') {
  dialog.className = mode;
  dialog.innerHTML = content + '<div role="status" class="alert"></div>';
  if (!dialog.open) {
    if (tour) dialog.show();
    else dialog.showModal();
  }
  dialog.scrollTop = 0;
  document.body.classList.add('panel-open');
}
function detail(id) {
  const row = state.run.rows.find((r) => r.id === id);
  if (!row) throw new Error('Payout unavailable.');
  state.detail = id;
  state.retried = false;
  state.method = row.deltaCents > 0 ? 'credit' : '';
  panel(detailView(state), 'drawer');
}
function renderHistory() {
  panel(`<div class="panel-heading"><h2>Saved runs</h2>${tiny('close', 'Close', 'x')}</div>
    <div class="panel-body"><p>Runs and approvals stay in this browser. Opening a run also opens its sandbox ledger.</p>
      ${
        runs.length
          ? runs
              .map(
                (r) => `<button data-action="restore" data-id="${r.id}" class="saved">
        <span><strong>${date(r.started)} · ${time(r.started)}</strong>
        <small>${r.repair.accepted ? 'Verified' : 'Blocked'} · ${r.rows.length} payouts · ${r.id.slice(0, 8)}</small></span>
        ${icon(r.id === state.run?.id ? 'check' : 'chevron-right')}</button>`,
              )
              .join('')
          : '<div class="blank">No runs saved yet.</div>'
      }
    </div>`);
}
function resetPrompt() {
  panel(`<div class="panel-heading"><h2>New sandbox</h2>${tiny('close', 'Close', 'x')}</div>
    <div class="panel-body"><p>Start the same incident with an empty ledger. You can still open previous decisions from Saved runs.</p>
      <div class="controls">${btn('close', 'Cancel') + btn('new-space', 'Start fresh', 'rotate-ccw', 'primary')}</div></div>`);
}

async function createRun(space) {
  const id = crypto.randomUUID(),
    started = new Date().toISOString();
  const outcome = await runWorker({ type: 'run', seed: 42 });
  return { id, space, started, ...outcome };
}
async function execute() {
  if (state.busy) return;
  state.busy = true;
  close();
  state.page = 'repair';
  $('#main').innerHTML = logView(null, 0, true);
  $('#header').innerHTML = header();
  try {
    const run = await createRun(state.space);
    if (store) {
      await store.save(run);
      await reloadStore();
    } else {
      state.run = run;
      state.attempt = run.repair.attempts.length;
    }
  } finally {
    state.busy = false;
    go('repair');
    if (!store) notice('Browser storage unavailable. Approvals are disabled.');
  }
}
async function approve(retry = false) {
  if (!store) throw new Error('Enable browser storage to record a decision.');
  if (writing) return;
  writing = true;
  const id = state.detail;
  try {
    const method = retry ? state.entries.find((e) => e.payoutId === id)?.method : state.method;
    const answer = await store.approve(state.run.id, id, method);
    await reloadStore();
    state.retried = !answer.added;
    render();
    if (state.detail === id) panel(detailView(state), 'drawer');
  } finally {
    writing = false;
  }
}
function download() {
  const { run, entries, page } = state;
  const body = { synthetic: true, currency: 'USD', units: 'cents', runId: run.id, entries };
  if (page !== 'ledger') body.run = run;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'contractheal-' + (page === 'ledger' ? 'ledger-' : 'run-') + run.id.slice(0, 8) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function clearLab() {
  $('#lab-result').replaceChildren();
  $('#experiment').replaceChildren();
}
async function checkRule(experiment = false) {
  const result = $('#lab-result'),
    input = $('#guard'),
    button = $('[data-action="check"]');
  const output = $('#experiment'),
    code = input.value;
  if (button.disabled) return;
  button.disabled = true;
  clearLab();
  result.textContent = 'Running checks…';
  try {
    const trial = await runWorker({ type: experiment ? 'experiment' : 'check', code, seed: 42 });
    if (input.value !== code) return;
    result.innerHTML = showVerdict(experiment ? trial.baseline : trial);
    if (experiment) {
      const summary = trial.baseline.accepted
        ? 'The rule already passed. No change needed.'
        : trial.accepted
          ? 'Verified a repair. This trial stays in the rule lab.'
          : 'Stopped without a verified patch. Reserved failures cannot be used for training.';
      output.innerHTML =
        trial.attempts
          .map(
            (step, i) =>
              `<div class="trial"><code>${i + 1}. ${esc(step.code)}</code>
        <b class="${step.accepted ? 'mint' : 'orange'}">${step.passed} / ${step.total}</b></div>`,
          )
          .join('') + `<p>${summary}</p>`;
      output.scrollIntoView({ block: 'nearest' });
    }
  } catch (error) {
    result.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

// A disposable, narrated run. The walkthrough exercises the same checker and
// decision logic without saving anything to the viewer's review workspace.
function scenes(run) {
  const [maya, noah, partial, credit, unknown] = run.rows;
  const rejected = run.repair.attempts.findIndex((a) => !a.accepted);
  const last = run.repair.attempts.at(-1);
  const count = (status) => run.rows.filter((r) => r.status === status).length;
  return [
    [
      'overview',
      'A silent payout bug',
      'Maya earned $135 from two sales. After losing a dispute, she should have kept $45. The code skipped the $90 withdrawal.',
      9500,
    ],
    [
      'repair',
      'Reproduce the failure',
      `The original handler failed ${run.repair.baseline.total - run.repair.baseline.passed} checks. The learner gets the smallest visible failure and proposes a new condition.`,
      8500,
      { attempt: 0 },
    ],
    ...(rejected >= 0
      ? [
          [
            'repair',
            'Reject the first repair',
            `The agent tried “${run.repair.attempts[rejected].code}”. It fixes the missing withdrawal, but a repeated delivery would charge Maya twice.`,
            8500,
            { attempt: rejected + 1 },
          ],
        ]
      : []),
    [
      'repair',
      'Verify the new rule',
      `The learner now checks whether the sale was already reversed. It passed ${last.total} cases, including ${last.reservedTotal} withheld from training.`,
      8500,
      { attempt: run.repair.attempts.length },
    ],
    [
      'payouts',
      'Replay the history',
      `The verified rule replays ${run.rows.length} payouts. ${count('proposed')} need corrections, ${count('unchanged')} can stay as they are and ${count('review')} need investigation.`,
      8000,
    ],
    [
      'payouts',
      'Avoid a second charge',
      'A support note says Noah’s sale was fixed by hand. The ledger confirms the $90 debit. Nothing remains to collect.',
      8500,
      { row: noah },
    ],
    [
      'payouts',
      'Account for partial fixes',
      'Support already recovered $30 from Isla. Only $60 remains. Each decision starts from what actually happened.',
      7500,
      { row: partial },
    ],
    [
      'payouts',
      'Catch overcorrections',
      'Mateo had $100 deducted instead of $90. He is owed a $10 credit.',
      6500,
      { row: credit },
    ],
    [
      'payouts',
      'Stop on missing evidence',
      'Amara’s adjustment history is missing. The system refuses to guess and sends the case to manual review.',
      7200,
      { row: unknown },
    ],
    [
      'payouts',
      'Leave the decision to a person',
      'A reviewer can deduct, spread, or waive Maya’s $90 overpayment. Here we simulate their choice to split it across three payouts.',
      8500,
      { row: maya, step: 'choose' },
    ],
    [
      'payouts',
      'Record the decision once',
      'The simulated reviewer approves three $30 deductions. One new receipt records the plan. The original payout stays untouched.',
      8000,
      { row: maya, step: 'approve' },
    ],
    [
      'payouts',
      'Retry the same approval',
      'The second approval finds the existing receipt. No second deduction is scheduled.',
      6300,
      { row: maya, step: 'repeat' },
    ],
    [
      'ledger',
      'One decision, one entry',
      'The ledger preserves the original payout and the three-part plan. This local demo used synthetic data and sent no money.',
      8000,
      { step: 'ledger' },
    ],
  ];
}
async function watch() {
  const previous = state;
  state = { ...initial(), busy: true };
  try {
    const run = await createRun('walkthrough');
    if (!run.repair.accepted) throw new Error('The repair did not pass verification.');
    tour = { previous, scenes: scenes(run), index: 0, paused: false };
    state = { ...initial(), run, space: run.space };
    document.body.classList.add('touring');
    for (const element of [$('#header'), $('#main'), $('#footer'), dialog]) element.inert = true;
    showScene(0);
  } catch (error) {
    state = previous;
    throw error;
  }
}
function showScene(index) {
  clearTimeout(tour.timer);
  if (index >= tour.scenes.length) {
    exitTour();
    return;
  }
  tour.index = Math.max(0, index);
  const [page, title, text, duration, opts = {}] = tour.scenes[tour.index];
  state.attempt = opts.attempt ?? 0;
  state.entries = [];
  if (['approve', 'repeat', 'ledger'].includes(opts.step)) {
    const entry = (tour.entry ??= decision(state.run, 'PAY-1042', 'split').entry);
    state.entries = [entry];
    if (opts.step === 'repeat') {
      const second = decision(state.run, 'PAY-1042', 'split', entry);
      state.retried = !second.added;
    }
  }
  go(page);
  if (opts.row) {
    state.detail = opts.row.id;
    state.method = opts.step ? 'split' : '';
    state.retried = opts.step === 'repeat' && state.retried;
    panel(detailView(state), 'drawer');
    if (opts.step === 'choose') {
      dialog.classList.add('choice');
      dialog.scrollTop = dialog.scrollHeight;
    } else if (
      opts.step &&
      dialog.querySelector('.receipt').getBoundingClientRect().bottom > dialog.clientHeight
    ) {
      dialog.scrollTop = dialog.querySelector('.receipt').offsetTop - 60;
    }
  }
  const count = tour.scenes.length;
  $('#tour').innerHTML = `<section class="guide${tour.paused ? ' paused' : ''}" aria-label="Guided demo">
    <div class="guide-count">DEMO ${tour.index + 1} / ${count}</div>
    <div aria-live="polite"><strong>${title}</strong><p>${text}</p></div><div class="controls">
      ${tiny('prev', 'Previous step', 'skip-back')}${tiny('pause', tour.paused ? 'Play' : 'Pause', tour.paused ? 'play' : 'pause')}
      ${tiny('next', 'Next step', 'skip-forward')}${tiny('exit', 'Exit demo', 'x')}</div>
    </section>`;
  if (!tour.paused)
    $('#tour .guide')
      .getAnimations({ subtree: true })
      .find((a) => a.animationName === 'time')
      ?.effect.updateTiming({ duration });
  if (!tour.paused) tour.timer = setTimeout(() => showScene(tour.index + 1), duration);
}
function exitTour() {
  clearTimeout(tour.timer);
  close();
  state = tour.previous;
  tour = null;
  $('#tour').innerHTML = '';
  document.body.classList.remove('touring');
  for (const element of [$('#header'), $('#main'), $('#footer'), dialog]) element.inert = false;
  render();
}

async function action(button) {
  const { action, step, id, filter, index, code } = button.dataset;
  if (tour) {
    if (action === 'exit') exitTour();
    if (action === 'next') showScene(tour.index + 1);
    if (action === 'prev') showScene(tour.index - 1);
    if (action === 'pause') {
      tour.paused = !tour.paused;
      showScene(tour.index);
    }
    return;
  }
  if (state.busy || writing) return;
  if (Object.hasOwn(pages, action)) return go(action);
  switch (action) {
    case 'close':
      close();
      break;
    case 'event':
      document
        .querySelectorAll('[data-step]')
        .forEach((el) => el.setAttribute('aria-pressed', String(el === button)));
      $('#event-tip').innerHTML = focusEvent(Number(step));
      break;
    case 'evidence':
      panel(sourceView());
      break;
    case 'run':
      await execute();
      break;
    case 'attempt':
      state.attempt = Number(index);
      render();
      break;
    case 'lab':
      panel(labView());
      break;
    case 'sample':
      $('#guard').value = code;
      clearLab();
      break;
    case 'experiment':
      await checkRule(true);
      break;
    case 'check':
      await checkRule();
      break;
    case 'filter':
      state.filter = filter;
      render();
      break;
    case 'detail':
      detail(id);
      break;
    case 'approve':
      await approve();
      break;
    case 'retry':
      await approve(true);
      break;
    case 'copy':
      await navigator.clipboard.writeText(state.run.rows.find((r) => r.id === state.detail).message);
      button.textContent = 'Copied';
      break;
    case 'export':
      download();
      break;
    case 'history':
      if (store) {
        await reloadStore();
        render();
        renderHistory();
      } else notice('Browser storage unavailable.');
      break;
    case 'restore': {
      const run = runs.find((r) => r.id === id);
      await store.select({ id, space: run.space });
      await reloadStore();
      go('repair');
      break;
    }
    case 'reset':
      resetPrompt();
      break;
    case 'new-space': {
      const space = crypto.randomUUID();
      if (store) await store.select({ space });
      state = { ...initial(), space };
      go('overview');
      break;
    }
    case 'tour':
      await watch();
      break;
  }
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (button) action(button).catch((error) => notice(error.message));
  else if (event.target === dialog && !tour) {
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      close();
  } else if (event.target.closest('[data-row]') && !tour)
    detail(event.target.closest('[data-row]').dataset.row);
});
document.addEventListener('input', (event) => {
  if (event.target.type === 'search') {
    state.query = event.target.value;
    $('#rows').innerHTML = payoutRows(state);
  }
  if (event.target.id === 'guard') clearLab();
});
document.addEventListener('change', (event) => {
  if (event.target.id === 'resolution') {
    state.method = event.target.value;
    const row = state.run.rows.find((r) => r.id === state.detail);
    $('#plan').innerHTML = planView(row, state.method);
    $('[data-action="approve"]').disabled = !state.method;
  }
});
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  close();
});
document.addEventListener('keydown', (event) => {
  if (tour) {
    if (event.key === 'Escape') exitTour();
    else if (event.key === 'ArrowRight') showScene(tour.index + 1);
    else if (event.key === 'ArrowLeft') showScene(tour.index - 1);
  } else if (event.key === 'Enter' && event.target.id === 'guard') checkRule();
});

try {
  store = await openLedger();
  await reloadStore();
} catch (error) {
  store = null;
  notice('Local storage unavailable. The sandbox is read-only.');
}
render();
if (location.hash === '#demo') watch().catch((error) => notice(error.message));
