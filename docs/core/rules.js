// Checker-owned payout contract. The repair agent never receives it.
export const rules = Object.freeze({
  sale: 'sale',
  // A close notification is informational. Any number of messages describing
  // an actual reversal cancel exactly one net sale.
  reversals: Object.freeze(['withdrawal', 'refund']),
  publicFees: Object.freeze([1000, 0, 2500]),
  reservedFees: Object.freeze([375, 725, 1250, 5000, 10_000]),
  reservedCases: 128,
});

// Independent oracle: sum the set of unreversed sales, without consulting a
// guard or a running payout balance. Use exact integer arithmetic for fees.
export function expectedBalances(events, feeBps) {
  const sales = new Map();
  const cancelled = new Set();
  return events.map((event) => {
    if (event.type === rules.sale) sales.set(event.saleId, event.grossCents);
    if (rules.reversals.includes(event.type)) cancelled.add(event.saleId);
    let total = 0n;
    for (const [id, cents] of sales) {
      if (cancelled.has(id)) continue;
      const gross = BigInt(cents);
      const fee = (gross * BigInt(feeBps) + 5_000n) / 10_000n;
      total += gross - fee;
    }
    return Number(total);
  });
}
