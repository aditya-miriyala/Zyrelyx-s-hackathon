// The only editable part of the payout program is a Boolean withdrawal guard.
// Patches are data, never JavaScript source passed to eval or Function.
export const features = Object.freeze([
  'sale.reversed',
  'sale.closedLost',
  'sale.refunded',
  'sale.withdrawn',
  'delivery.seen',
  'batch.reversed',
]);
export const broken = Object.freeze(['!sale.reversed', '!sale.closedLost']);

function validate(patch) {
  if (!Array.isArray(patch) || patch.length > features.length) {
    throw new TypeError('Expected a bounded withdrawal guard.');
  }
  if (patch.length === 1 && patch[0] === 'false') return;
  const used = new Set();
  for (const term of patch) {
    if (typeof term !== 'string') throw new TypeError('Invalid guard term.');
    const name = term.startsWith('!') ? term.slice(1) : term;
    if (!features.includes(name))
      throw new SyntaxError('Use true, false, or listed features with ! and &&.');
    if (used.has(name)) throw new SyntaxError('Use each feature at most once.');
    used.add(name);
  }
}

export function parseGuard(code) {
  if (typeof code !== 'string' || code.length > 256) {
    throw new SyntaxError('Enter a guard of at most 256 characters.');
  }
  const patch =
    code.trim() === 'true' ? [] : code.split('&&').map((s) => s.trim().replace(/^!\s+/, '!'));
  validate(patch);
  return patch;
}

export function formatGuard(patch) {
  validate(patch);
  return patch.join(' && ') || 'true';
}

// All candidates are validated before the first evaluation.
export function matches(patch, state) {
  if (patch[0] === 'false') return false;
  return patch.every((term) => (term.startsWith('!') ? !state[term.slice(1)] : state[term] === true));
}

function validateDelivery(event, previous) {
  if (
    !event ||
    !['sale', 'lost', 'withdrawal', 'refund'].includes(event.type) ||
    typeof event.id !== 'string' ||
    !event.id.trim() ||
    typeof event.saleId !== 'string' ||
    !event.saleId.trim()
  ) {
    throw new TypeError('Each event needs a supported type, id and saleId.');
  }
  if (
    event.type === 'sale' &&
    (!Number.isSafeInteger(event.grossCents) || event.grossCents < 0 || event.grossCents > 1e11)
  ) {
    throw new RangeError('Gross sale amount must be integer cents between 0 and 100000000000.');
  }
  if (
    previous &&
    (previous.type !== event.type ||
      previous.saleId !== event.saleId ||
      (event.type === 'sale' && previous.grossCents !== event.grossCents))
  ) {
    throw new Error('Conflicting deliveries with the same event id.');
  }
}

// Settlement: each captured sale starts its own state machine. Closure changes
// dispute metadata; only a refund or funds withdrawal can reverse the net.
export function trace(events, feeBps, patch) {
  validate(patch);
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10_000) {
    throw new RangeError('Fee must be integer basis points between 0 and 10000.');
  }
  if (!Array.isArray(events)) throw new TypeError('Expected an event array.');
  const sales = new Map();
  const deliveries = new Map();
  const steps = [];
  let balance = 0;
  let batchReversed = false;

  for (const event of events) {
    const previous = deliveries.get(event?.id);
    validateDelivery(event, previous);
    deliveries.set(event.id, event);
    const sale = sales.get(event.saleId);
    let state = null;

    if (event.type === 'sale') {
      if (sale && sale.gross !== event.grossCents) throw new Error('Conflicting sale amounts.');
      if (!sale) {
        const gross = event.grossCents;
        const net = gross - Math.round((gross * feeBps) / 10_000);
        sales.set(event.saleId, {
          gross,
          net,
          closedLost: false,
          reversed: false,
          withdrawn: false,
          refunded: false,
        });
        balance += net;
      }
    } else if (!sale) {
      throw new Error('Referenced sale must exist before a payout event.');
    } else if (event.type === 'lost') {
      sale.closedLost = true;
    } else if (event.type === 'refund') {
      if (!sale.reversed) balance -= sale.net;
      sale.refunded = true;
      sale.reversed = true;
      batchReversed = true;
    } else {
      state = {
        'sale.reversed': sale.reversed,
        'sale.closedLost': sale.closedLost,
        'sale.refunded': sale.refunded,
        'sale.withdrawn': sale.withdrawn,
        'delivery.seen': Boolean(previous),
        'batch.reversed': batchReversed,
      };
      if (matches(patch, state)) {
        balance -= sale.net;
        sale.reversed = true;
        sale.withdrawn = true;
        batchReversed = true;
      }
    }

    if (!Number.isSafeInteger(balance)) throw new RangeError('Payout exceeds safe integer cents.');
    steps.push({ balance, state });
  }
  return steps;
}

export function payout(events, feeBps, patch) {
  const steps = trace(events, feeBps, patch);
  return steps.at(-1)?.balance ?? 0;
}
