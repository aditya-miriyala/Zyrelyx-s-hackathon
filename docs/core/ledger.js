// Only the review UI can call approve. Repair candidates have no ledger operation.
export const resolutions = Object.freeze({
  credit: 'Credit next payout',
  deduct: 'Deduct from next payout',
  split: 'Spread over three payouts',
  waive: 'Write off overpayment',
});

export function plan(row, method) {
  const delta = row?.deltaCents;
  if (
    row?.status !== 'proposed' ||
    !Number.isSafeInteger(delta) ||
    delta === 0 ||
    ![row.paidCents, row.expectedCents, row.priorCents].every(Number.isSafeInteger) ||
    row.expectedCents - row.paidCents - row.priorCents !== delta
  ) {
    throw new Error('A verified outstanding amount is required.');
  }
  if (delta > 0 ? method !== 'credit' : !['deduct', 'split', 'waive'].includes(method)) {
    throw new Error('Select a valid resolution for this payout.');
  }
  if (method === 'waive') return { amountCents: 0, waivedCents: -delta, schedule: [] };
  if (method !== 'split') return { amountCents: delta, waivedCents: 0, schedule: [delta] };
  const count = Math.min(-delta, 3);
  const share = Math.trunc(delta / count);
  const schedule = Array.from({ length: count }, (_, i) => share - (i < -delta % count ? 1 : 0));
  return { amountCents: delta, waivedCents: 0, schedule };
}

// The key is scoped to the independent demo workspace and source payout,
// deliberately excluding method, amount, and run id. Replays cannot bill twice.
export function decision(run, payoutId, method, existing) {
  if (!run?.repair?.accepted) throw new Error('A verified repair is required.');
  const row = run.rows.find((r) => r.id === payoutId);
  if (!row) throw new Error('Unknown payout.');
  if (existing) {
    if (existing.space !== run.space || existing.payoutId !== payoutId)
      throw new Error('Mismatched receipt.');
    return { added: false, entry: existing };
  }
  return {
    added: true,
    entry: {
      space: run.space,
      runId: run.id,
      payoutId,
      name: row.name,
      method,
      paidCents: row.paidCents,
      expectedCents: row.expectedCents,
      priorCents: row.priorCents,
      deltaCents: row.deltaCents,
      ...plan(row, method),
      createdAt: new Date().toISOString(),
    },
  };
}

function transaction(db, names, fn, mode = 'readwrite') {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('Ledger transaction aborted.'));
    function read(store, key, cb) {
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => {
        try {
          cb(req.result);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    }
    fn(tx, read, (value) => {
      result = value;
    });
  });
}

export async function openLedger() {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('contractheal-demo-v1', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('runs', { keyPath: 'id' });
      db.createObjectStore('entries', { keyPath: ['space', 'payoutId'] });
      db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return {
    async snapshot() {
      return transaction(
        db,
        ['runs', 'entries', 'meta'],
        (tx, read, finish) => {
          const state = { runs: [], entries: [] };
          for (const key of ['runs', 'entries']) {
            const req = tx.objectStore(key).getAll();
            req.onsuccess = () => {
              state[key] = req.result;
            };
          }
          read('meta', 'current', (current) => {
            state.current = current;
            finish(state);
          });
        },
        'readonly',
      );
    },
    select(current) {
      return transaction(db, ['meta'], (tx) => tx.objectStore('meta').put(current, 'current'));
    },
    save(run) {
      return transaction(db, ['runs', 'meta'], (tx) => {
        tx.objectStore('runs').add(run);
        tx.objectStore('meta').put({ space: run.space, id: run.id }, 'current');
      });
    },
    approve(runId, payoutId, method) {
      // One serializable transaction re-reads the saved evidence and deduplicates
      // competing clicks (including from other tabs) before appending the entry.
      return transaction(db, ['runs', 'entries', 'meta'], (tx, read, finish) => {
        read('runs', runId, (run) => {
          if (!run) throw new Error('Run not found.');
          read('meta', 'current', (current) => {
            if (current?.id !== runId) throw new Error('The active run changed. Refresh to review it.');
            read('entries', [run.space, payoutId], (existing) => {
              const result = decision(run, payoutId, method, existing);
              if (result.added) tx.objectStore('entries').add(result.entry);
              finish(result);
            });
          });
        });
      });
    },
  };
}
