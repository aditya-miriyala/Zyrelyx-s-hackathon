import { matchNote } from './notes.js';
import { payout } from './repair.js';
import { broken, formatGuard } from './payout.js';
import { expectedBalances } from './rules.js';

// Synthetic snapshots. The observed payout and ledger amounts are input data,
// independent of the agent, the replay implementation and the test answers.
function record(number, name, feeBps, paidCents, products, options = {}) {
  const { sequence = ['lost', 'withdrawal'], disputed = 0, entries = [], note = null } = options;
  const sales = products.map(([product, grossCents], i) => ({
    id: 'E-' + number + '-' + (i + 1),
    type: 'sale',
    saleId: 'S-' + (2 * number + i),
    product,
    grossCents,
  }));
  const events = [...sales];
  for (const type of sequence) {
    events.push(
      type === 'repeat'
        ? { ...events[events.length - 1] }
        : {
            id: 'E-' + number + '-' + (events.length + 1),
            type,
            saleId: sales[disputed].saleId,
          },
    );
  }
  const adjustments =
    entries === null
      ? null
      : entries.map(([cents, index = disputed], i) => ({
          id: 'ADJ-' + number + '-' + (i + 1),
          saleId: sales[index].saleId,
          cents,
        }));
  return {
    id: 'PAY-' + number,
    name,
    date: '2026-12-' + String(number - 1013).padStart(2, '0'),
    feeBps,
    paidCents,
    events,
    adjustments,
    note,
  };
}

export const history = [
  record(1042, 'Maya Chen', 1000, 13500, [
    ['Studio Presets', 10000],
    ['Texture Pack', 5000],
  ]),
  record(
    1041,
    'Noah Kim',
    1000,
    13500,
    [
      ['Analog Dawn', 10000],
      ['Grain Kit', 5000],
    ],
    {
      entries: [[-9000]],
      note: 'Sorted Analog Dawn on Tuesday. I took the money back manually.',
    },
  ),
  record(
    1040,
    'Isla Brooks',
    1000,
    13500,
    [
      ['Ink Brushes', 10000],
      ['Ink Stamps', 5000],
    ],
    {
      entries: [[-3000]],
      note: 'Posted a partial debit for S-2080.',
    },
  ),
  record(
    1039,
    'Mateo Ruiz',
    1000,
    13500,
    [
      ['Orbit Grid', 10000],
      ['Orbit Icons', 5000],
    ],
    {
      entries: [[-10000]],
      note: 'Debited the gross amount for Orbit Grid by hand.',
    },
  ),
  record(
    1038,
    'Amara James',
    800,
    9200,
    [
      ['Vocal Course', 8000],
      ['Warmups', 2000],
    ],
    {
      entries: null,
    },
  ),
  record(
    1037,
    'Kenji Sato',
    1200,
    11000,
    [
      ['Loop Library', 4500],
      ['Synth Lab', 8000],
    ],
    {
      disputed: 1,
    },
  ),
  record(
    1036,
    'Olivia Stone',
    750,
    4051,
    [
      ['Brand Studio', 7985],
      ['Type Guide', 4380],
    ],
    {
      sequence: ['withdrawal', 'repeat', 'lost'],
    },
  ),
  record(
    1035,
    'Aisha Khan',
    1000,
    17955,
    [
      ['Drawing Class', 15900],
      ['Field Notes', 4050],
    ],
    {
      note: 'Posted a manual debit for Drawing Class.',
    },
  ),
  record(
    1034,
    'Luca Rossi',
    1000,
    8639,
    [
      ['Film Lab', 3999],
      ['Light Study', 5600],
    ],
    {
      sequence: ['lost', 'withdrawal', 'repeat', 'withdrawal'],
    },
  ),
  record(
    1033,
    'Renée Park',
    1000,
    2880,
    [
      ['Calm Sounds', 4000],
      ['Forest Ambience', 3200],
    ],
    {
      sequence: ['refund'],
    },
  ),
  record(
    1032,
    'Jonah Reed',
    1500,
    27200,
    [
      ['Music Theory', 20000],
      ['Piano Basics', 12000],
    ],
    {
      entries: [[-2500], [-2500]],
      note: 'Partial debit applied for Music Theory.',
    },
  ),
  record(
    1031,
    'Zoya Ali',
    1000,
    10395,
    [
      ['Baking Lab', 5050],
      ['Bread Basics', 6500],
    ],
    {
      entries: [[-4545]],
      note: 'Did we apply a manual debit for Baking Lab? Please check.',
    },
  ),
  record(
    1030,
    'Leo Wu',
    500,
    23750,
    [
      ['Clay Forms', 10000],
      ['Glaze Workshop', 15000],
    ],
    {
      entries: [[-9500], [-9500]],
    },
  ),
  record(
    1029,
    'Arya Patel',
    1000,
    11070,
    [
      ['Pattern Kit', 9500],
      ['Color Swatches', 2800],
    ],
    {
      sequence: [],
    },
  ),
  record(
    1028,
    'Nico Vega',
    2000,
    13600,
    [
      ['Motion School', 12000],
      ['Title Cards', 5000],
    ],
    {
      sequence: ['lost', 'repeat', 'withdrawal'],
    },
  ),
  record(
    1027,
    'Sara Lin',
    1000,
    22050,
    [
      ['Portrait Studio', 14500],
      ['Wedding Toolkit', 10000],
    ],
    {
      entries: [[-13050, 1]],
      note: 'Posted a manual debit for Portrait Studio.',
    },
  ),
  record(
    1026,
    'Elio Martins',
    800,
    7820,
    [
      ['Cover Art', 2500],
      ['Poster Studio', 6000],
    ],
    {
      disputed: 1,
    },
  ),
  record(
    1025,
    'Priya Nair',
    1000,
    7650,
    [
      ['Story Studio', 7000],
      ['Plot Planner', 1500],
    ],
    {
      entries: [[-6300]],
      note: 'Deducted the difference from balance for S-2050.',
    },
  ),
  record(1024, 'Ben Ortiz', 1000, null, [
    ['Color Lab', 6500],
    ['Studio Tools', 8500],
  ]),
  record(1023, 'June Park', 1000, 2339, [['Voice Library', 2599]]),
  record(
    1022,
    'Eli Baker',
    1000,
    900,
    [
      ['Travel Guide', 2000],
      ['City Maps', 1000],
    ],
    {
      sequence: ['refund', 'withdrawal', 'lost'],
    },
  ),
  record(
    1021,
    'Mia Rose',
    1000,
    12960,
    [
      ['Recipe Book', 5400],
      ['Supper Club', 9000],
    ],
    {
      entries: [[-4860], [-4860], [2400]],
      note: 'Posted a credit on Recipe Book.',
    },
  ),
  record(
    1020,
    'André King',
    1000,
    5400,
    [
      ['Practice Plan', 5000],
      ['Daily Journal', 1000],
    ],
    {
      sequence: ['lost'],
    },
  ),
  record(
    1019,
    'Linh Tran',
    1000,
    15300,
    [
      ['Ocean Prints', 12500],
      ['Cloud Prints', 4500],
    ],
    {
      entries: [[-11250]],
    },
  ),
];

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const dollars = (cents) => usd.format(Math.abs(cents) / 100);
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

function ledgerTotal(adjustments, sales) {
  if (!Array.isArray(adjustments)) return null;
  const seen = new Set();
  let total = 0;
  for (const entry of adjustments) {
    if (
      !hasText(entry?.id) ||
      seen.has(entry.id.trim()) ||
      !sales.has(entry.saleId) ||
      !Number.isSafeInteger(entry.cents)
    )
      return null;
    seen.add(entry.id.trim());
    total += entry.cents;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}

// Multiple sales can have the same creator. Check the adjustment against
// the *changed* sale, then reject opposite outstanding amounts that would
// otherwise hide each other behind the total for the payout.
function verifyTargets({ events, adjustments, feeBps }, patch) {
  if (!adjustments.length) return null;
  const groups = new Map();
  for (const event of events) {
    if (!groups.has(event.saleId)) groups.set(event.saleId, { events: [], entries: [] });
    groups.get(event.saleId).events.push(event);
  }
  for (const entry of adjustments) groups.get(entry.saleId).entries.push(entry);
  const directions = new Set();
  for (const group of groups.values()) {
    const before = payout(group.events, feeBps, broken);
    const after = payout(group.events, feeBps, patch);
    if (group.entries.length && before === after) {
      return 'An adjustment refers to a sale unaffected by the fix. Verify its purpose.';
    }
    const prior = group.entries.reduce((total, entry) => total + entry.cents, 0);
    const remainder = after - before - prior;
    if (!Number.isSafeInteger(prior) || !Number.isSafeInteger(remainder)) {
      return 'The adjustment for a sale could not be calculated safely.';
    }
    if (remainder) directions.add(Math.sign(remainder));
  }
  if (directions.size > 1)
    return 'Separate sales need opposite adjustments. Review each sale individually.';
  return null;
}

function draft({ id, name, paidCents, expectedCents, priorCents, deltaCents }) {
  const lines = [
    'Hi ' + name.trim().split(/\s+/)[0] + ', we reviewed your payout ' + id + '.',
    'You received ' + dollars(paidCents) + '.',
  ];
  if (paidCents > expectedCents) lines.push('We included a sale after its funds were withdrawn.');
  lines.push('The corrected amount is ' + dollars(expectedCents) + '.');
  if (priorCents) {
    lines.push(
      'Prior adjustments have ' +
        (priorCents < 0 ? 'reduced' : 'increased') +
        ' your balance by ' +
        dollars(priorCents) +
        '.',
    );
  }
  lines.push(
    deltaCents > 0
      ? 'We propose a credit of ' + dollars(deltaCents) + ' to cover the shortfall.'
      : 'We’re reviewing the remaining ' +
          dollars(deltaCents) +
          ' overpayment and will confirm the next steps before making any change.',
  );
  return lines.join(' ');
}

function reconcile(row, patch, sharedSource) {
  const { events, feeBps, paidCents, adjustments, note } = row;
  const evidence = {
    ...row,
    priorCents: null,
    noteMatch: null,
    originalCents: null,
    expectedCents: null,
    deltaCents: null,
    message: null,
  };
  const review = (reason) => ({ ...evidence, status: 'review', reason });
  if (!hasText(row.id) || !hasText(row.name)) {
    return review('The payout ID or creator name is missing. Confirm the recipient.');
  }
  if (sharedSource)
    return review('Another payout uses the same sale, event or balance entry. Confirm ownership.');
  if (!Array.isArray(events) || !events.length || events.some((event) => !event)) {
    return review('The payout history is missing or incomplete.');
  }
  const sales = new Set(events.filter((event) => event.type === 'sale').map((event) => event.saleId));
  const settled = new Set(
    events.filter((event) => ['withdrawal', 'refund'].includes(event.type)).map((event) => event.saleId),
  );
  const priorCents = ledgerTotal(adjustments, sales);
  evidence.priorCents = priorCents;
  if (!sales.size) return review('The original sale is missing from the event history.');
  if (events.some((event) => event.type === 'lost' && !settled.has(event.saleId))) {
    return review('The dispute closed, but there is no record of a withdrawal or refund.');
  }
  // Validate each history with the original engine first. One damaged receipt
  // must not interrupt a batch or generate an adjustment.
  try {
    evidence.originalCents = payout(events, feeBps, broken);
  } catch {
    return review('The event history or fee is invalid. Check the source records.');
  }
  evidence.expectedCents = payout(events, feeBps, patch);
  if (evidence.expectedCents !== expectedBalances(events, feeBps).at(-1)) {
    evidence.expectedCents = null;
    return review('The proposed fix disagrees with the payout rules on these events.');
  }
  if (!Number.isSafeInteger(paidCents) || paidCents < 0) {
    return review('The payout receipt is missing or invalid. Verify the amount paid.');
  }
  if (paidCents !== evidence.originalCents) {
    return review('The original code cannot reproduce this receipt. Investigate before adjusting it.');
  }
  if (priorCents === null)
    return review('The adjustment history is incomplete. Check the balance ledger.');
  const noteMatch = matchNote(note, events, adjustments);
  evidence.noteMatch = noteMatch;
  if (noteMatch && !noteMatch.verified) return review(noteMatch.reason);
  const targetIssue = verifyTargets(row, patch);
  if (targetIssue) return review(targetIssue);

  const deltaCents = evidence.expectedCents - paidCents - priorCents;
  if (!Number.isSafeInteger(deltaCents)) return review('The adjustment could not be calculated safely.');
  if (deltaCents === 0) {
    const reason = priorCents
      ? 'Already corrected by hand. The ledger covers the full difference.'
      : 'The recorded payout matches the replay. No change is needed.';
    return { ...evidence, status: 'unchanged', deltaCents, reason };
  }

  let reason =
    'The dispute closed before the withdrawal. The original payout included the reversed sale.';
  if (deltaCents > 0) {
    reason = 'Previous deductions left the creator short by ' + dollars(deltaCents) + '.';
  } else if (priorCents < 0) {
    reason = 'Support corrected part of the overpayment. ' + dollars(deltaCents) + ' remains.';
  } else if (priorCents > 0) {
    reason = 'A previous credit increased the overpayment to ' + dollars(deltaCents) + '.';
  }
  const proposal = { ...evidence, status: 'proposed', deltaCents, reason };
  return { ...proposal, message: draft(proposal) };
}

// A retry within one payout is valid. The same source appearing in two
// payouts, however, could charge two creators for a single reversal.
function sharedSources(records) {
  const payoutIds = new Set();
  const owners = new Map();
  const conflicts = new Set();
  function register(key, id, index) {
    if (!hasText(id)) return;
    const reference = key + ':' + id.trim();
    const first = owners.get(reference);
    if (first === undefined) owners.set(reference, index);
    else if (first !== index) {
      conflicts.add(first);
      conflicts.add(index);
    }
  }
  records.forEach((row, index) => {
    if (hasText(row?.id)) {
      const id = row.id.trim();
      if (payoutIds.has(id)) throw new Error('Duplicate payout IDs make this batch ambiguous.');
      payoutIds.add(id);
    }
    if (Array.isArray(row?.events)) {
      for (const event of row.events) {
        register('event', event?.id, index);
        register('sale', event?.saleId, index);
      }
    }
    if (Array.isArray(row?.adjustments)) {
      for (const entry of row.adjustments) {
        register('entry', entry?.id, index);
        register('sale', entry?.saleId, index);
      }
    }
  });
  return conflicts;
}

/** Call only after the independent checker has accepted a patch. */
export function scan(patch, records = history) {
  if (patch == null) throw new Error('History replay requires an accepted patch.');
  formatGuard(patch); // Reject invalid patch data before examining any records.
  const shared = sharedSources(records);
  return records.map((row, index) => reconcile(row ?? {}, patch, shared.has(index)));
}
