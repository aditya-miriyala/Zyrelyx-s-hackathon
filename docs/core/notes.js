// A small, offline nearest-neighbour model. Only evidence linking uses this score.
// Dollar amounts, payout outcomes and any approval live outside the model.
const examples = [
  ['debit', 'took the money back manually'],
  ['debit', 'posted a manual debit'],
  ['debit', 'deducted the difference from balance'],
  ['debit', 'debited the creator by hand'],
  ['debit', 'charged back the payout'],
  ['debit', 'partial debit applied'],
  ['credit', 'paid the missing amount'],
  ['credit', 'credited the creator manually'],
  ['credit', 'added money back to balance'],
  ['credit', 'posted a credit'],
  ['credit', 'reimbursed the difference by hand'],
  ['uncertain', 'going to adjust the balance later'],
  ['uncertain', 'asked for a manual correction'],
  ['uncertain', 'waiting for confirmation'],
  ['uncertain', 'please check this payout'],
  ['uncertain', 'looking into the dispute'],
];

function tokens(text) {
  return (
    text
      .toLowerCase()
      .match(/[a-z]+/g)
      ?.filter((word) => !['the', 'a', 'to', 'from', 'by', 'for', 'and', 'this'].includes(word)) ?? []
  );
}

const corpus = examples.map(([action, text]) => ({ action, terms: new Set(tokens(text)) }));
const weights = new Map();
for (const { terms } of corpus) {
  for (const term of terms) {
    const frequency = corpus.filter((entry) => entry.terms.has(term)).length;
    weights.set(term, 1 + Math.log((corpus.length + 1) / (frequency + 1)));
  }
}

// L2-normalize binary term frequency × inverse document frequency vectors.
function vector(terms) {
  const known = [...terms].filter((term) => weights.has(term));
  const length = Math.hypot(...known.map((term) => weights.get(term)));
  return new Map(known.map((term) => [term, weights.get(term) / length]));
}

const training = corpus.map(({ action, terms }) => ({ action, features: vector(terms) }));

// High similarity is not proof of completion. Require an affirmative past
// action and abstain on requests, cancellations, uncertainty or quoted sums.
function inconclusive(text) {
  const completed = /\b(took|posted|deducted|debited|charged|applied|paid|credited|added|reimbursed)\b/i;
  const uncertain =
    /[?$€£]|\d|\b(no|not|never|maybe|may|might|could|should|will|pending|if|please|unsure|check|without|would|did)\b|n['’]t\b/i;
  const unfinished =
    /\b(cancel|request|propos|undo|undid|revers|error|fail|mistak|incorrect|plan|void|reject|retract|invalid|intent|attempt|await)\w*/i;
  const mixed = /\b(debit|deduct|charg)\w*/i.test(text) && /\b(credit|reimburs)\w*/i.test(text);
  return !completed.test(text) || uncertain.test(text) || unfinished.test(text) || mixed;
}

function classify(text) {
  const features = vector(new Set(tokens(text)));
  const scores = { debit: 0, credit: 0, uncertain: 0 };
  for (const example of training) {
    let similarity = 0;
    for (const [term, weight] of example.features) {
      similarity += weight * (features.get(term) ?? 0);
    }
    scores[example.action] = Math.max(scores[example.action], similarity);
  }
  const [best, next] = Object.keys(scores).sort((a, b) => scores[b] - scores[a]);
  const score = Math.round(scores[best] * 100) / 100;
  if (
    inconclusive(text) ||
    features.size < 2 ||
    scores[best] < 0.65 ||
    scores[best] - scores[next] < 0.18
  ) {
    return { action: 'uncertain', score };
  }
  return { action: best, score };
}

/**
 * A note can identify a sale via a unique title or sale ID. Confirm the link
 * and direction against posted entries; never create an entry from prose.
 */
export function matchNote(note, events, adjustments) {
  if (note == null) return null;
  if (typeof note !== 'string' || !note.trim()) {
    return {
      saleId: null,
      action: 'uncertain',
      score: 0,
      verified: false,
      reason: 'The support note is unreadable. Confirm its contents with support.',
    };
  }
  const sales = events.filter((event) => event.type === 'sale');
  const refs = new Set(note.toUpperCase().match(/\bS-\d+\b/g) ?? []);
  const normalize = (text) =>
    ' ' +
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim() +
    ' ';
  const titleContext = normalize(note);
  for (const { saleId, product } of sales) {
    if (typeof product === 'string' && product.trim() && titleContext.includes(normalize(product))) {
      refs.add(saleId);
    }
  }
  const saleId = refs.size === 1 ? [...refs][0] : null;
  const { action, score } = classify(note.replace(/\bS-\d+\b/gi, ''));
  const result = { saleId, action, score, verified: false };
  if (!saleId || !sales.some((sale) => sale.saleId === saleId)) {
    result.reason = 'The support note does not identify a single sale in this payout.';
  } else if (action === 'uncertain') {
    result.reason = 'The support note is inconclusive. Confirm the adjustment with support.';
  } else if (
    !adjustments?.some(
      (entry) => entry.saleId === saleId && Math.sign(entry.cents) === (action === 'debit' ? -1 : 1),
    )
  ) {
    result.reason = 'The reported ' + action + ' for ' + saleId + ' has no matching balance entry.';
  } else {
    result.verified = true;
    result.reason = 'The ' + action + ' in the note matches a balance entry for ' + saleId + '.';
  }
  return result;
}
