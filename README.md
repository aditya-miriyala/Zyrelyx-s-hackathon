# ContractHeal

**Fix a payout bug, find the people it affected, and review what each creator is still owed.**

[Open the working app](https://aditya-miriyala.github.io/Zyrelyx-s-hackathon/) · [Play the hands-free demo](https://aditya-miriyala.github.io/Zyrelyx-s-hackathon/#demo) · [Watch the captioned recording](https://aditya-miriyala.github.io/Zyrelyx-s-hackathon/walkthrough.mp4)

Maya earned $90 and $45 after fees. A buyer won a dispute on the first sale. The dispute closed just before the withdrawal arrived, so the handler ignored the withdrawal and paid Maya $135. She should have received $45.

A code fix protects the next sale. It still leaves the team with a $90 question about Maya, and a harder question about everyone else. Did support already recover part of the money? Did they take too much? ContractHeal learns a repair, tests it independently, then goes back through the records to answer those questions.

All creators, balances and messages are synthetic. The app never contacts a payment service or sends a message.

## Try it

1. Choose **Run repair**. Open **Attempt 1** to see why a rule that fixes Maya’s example charges a repeated withdrawal twice. **Attempt 2** checks whether that sale has already been reversed.
2. Choose **Review 24 payouts**. Noah's support note and balance entry agree, so he owes nothing. Isla has $60 left after a partial correction. Mateo is owed a $10 credit. Amara has missing records and no approval button.
3. Open **Maya Chen**, select **Spread over three payouts**, and approve. Select **Approve again**. The ledger still contains just one entry, with three $30 deductions planned.
4. Try **Test a rule**. The expression `!batch.reversed` passes all 128 visible cases but fails on held-out cases. Try `true` and **Try automatic repair** to train from a different starting point. Experiments cannot change a saved run.
5. **Export run** saves the full trace and evidence as JSON. **Saved runs** restores prior runs. **New sandbox** gives you a fresh ledger.

**Watch demo** presents a real repair and replay automatically. The review segment simulates a person's decision in disposable memory. It cannot affect the interactive ledger. Use the arrow keys to navigate or Escape to exit.

## Run locally

Serve the static site over localhost or HTTPS in a modern browser. No account, package installation or API key is needed for the app.

```sh
git clone https://github.com/aditya-miriyala/Zyrelyx-s-hackathon.git
cd Zyrelyx-s-hackathon
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open [localhost](http://127.0.0.1:8080/) or [start the walkthrough](http://127.0.0.1:8080/#demo). GitHub Pages serves the same `docs/` directory from `main`.

### Reproduce the results

Use Node.js 22 or newer for the engine tests and benchmark. The original Python 3.9+ reconciliation exercise is also available.

```sh
npm test
npm run bench
npm run bench -- 17
python3 -m unittest discover -s tests -v
python3 -m contractheal.demo
```

The optional browser test starts a temporary local server. It exercises the real worker, rule lab, review flow, IndexedDB, JSON export, repeat approval, sandbox reset and walkthrough at desktop and mobile widths.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tools/browser_smoke.py
```

## What runs where

```mermaid
flowchart TD
  A["Broken withdrawal rule"] --> B["Independent checker"]
  B -->|Visible failure| C["Repair agent"]
  C -->|Candidate guard| B
  B -->|Budget exhausted or reserved-only failure| D["Stop and record the run"]
  B -->|All cases pass| E["Replay history"]
  F["Receipts, notes and prior entries"] --> E
  E --> G["Leave alone"]
  E --> H["Manual review"]
  E --> I["Propose a correction"]
  I -->|Human approval| J["Append one ledger entry"]
```

- **Repair agent** — [agent.js](docs/core/agent.js) uses counterexample-guided inductive program synthesis. From the first incorrect balance it learns whether a withdrawal should have been applied in that state. It remembers previous mistakes and searches for the shortest compatible condition, favoring terms in the original code. [repair.js](docs/core/repair.js) limits the main run to five proposals.
- **Checker** — [rules.js](docs/core/rules.js) independently sums unreversed sales using integer arithmetic. [checker.js](docs/core/checker.js) compares the candidate’s balance after every event. It tests retries, conflicts between refunds and withdrawals, notification order, fees, rounding and multiple sales. Only a shortest failing visible prefix goes back to the learner. A reserved-only failure stops the repair.
- **Execution boundary** — [payout.js](docs/core/payout.js) interprets a tiny grammar of six named Boolean features, negation, conjunction and constants. There is no arbitrary source execution. The main thread terminates the [worker](docs/core/worker.js) after eight seconds. Error and timeout paths cannot release a new correction batch.
- **Historical evidence** — [history.js](docs/core/history.js) checks that the old code reproduces each paid receipt and that the repair agrees with the independent rules. It detects shared source records and verifies which sale each prior entry changed. A [small English TF-IDF nearest-neighbor classifier](docs/core/notes.js) infers debit or credit intent. Product names or IDs link the note to a sale. A matching balance entry is required. Notes never supply amounts. Templates turn the verified numbers into unsent creator drafts.
- **Decisions** — [ledger.js](docs/core/ledger.js) calculates the difference in cents as `expected − paid − prior adjustments`. A reviewer can credit, deduct, split or waive. The browser reads the saved evidence and appends the decision in a single IndexedDB transaction keyed by sandbox and payout ID. Retrying the same approval or rerunning the repair in that sandbox cannot add a second entry.

## Measured results

Seed 42, synthetic fixtures, reproduced with `npm test` and `npm run bench`. Each check represents a complete event stream. All intermediate balances must match.

| Rule | Visible | Reserved | Total |
| --- | ---: | ---: | ---: |
| Original · `!sale.reversed && !sale.closedLost` | 109/128 | 52/128 | 161/256 |
| First proposal · `true` | 83/128 | 37/128 | 120/256 |
| Second proposal · `!sale.reversed` | 128/128 | 128/128 | 256/256 |

One of two proposals was accepted. The [exhaustive audit](tests/repair.test.js) evaluates all 730 canonical expressions in this grammar against an independent table of 16 reachable states. The checker accepted 10 equivalent valid expressions. Visible tests rejected 704 incorrect expressions and reserved tests rejected the remaining 16.

| Historical outcome | Payouts | Amount |
| --- | ---: | ---: |
| Credit proposed | 3 | $129.60 |
| Overpayment for the reviewer to resolve | 8 | $550.98 |
| Leave alone | 7 | No change |
| Manual review | 6 | Undetermined |

All 24 classifications and amounts matched the [independent fixture answers](tests/fixtures/history.js). No corrections were proposed on the 13 unchanged or uncertain cases. The benchmark prints local elapsed time, which varies by machine. External inference cost is $0.

## Scope and limits

This prototype handles one class of payout bug with full-sale reversals, a known fee per payout and sale capture before later notifications. It does not repair arbitrary code, execute partial refunds, handle multiple currencies or connect to production accounts. The finite audit only applies to this grammar and these semantics. The note classifier has 16 examples and can miss unfamiliar phrasing. The held-out cases are excluded from learner feedback but inspectable in the public source.

Each browser stores its own sandbox. Refreshing preserves approvals when IndexedDB is available. Clearing site data removes them. The demo cannot provide a shared, tamper-resistant audit log or guarantee exactly-once execution at a payment provider. A production deployment would need authenticated reviewers, durable server transactions, independent reconciliation and payment-provider idempotency.

## Credits

The incident is inspired by [Gumroad’s public dispute-ordering fix](https://github.com/antiwork/gumroad/pull/9465). [Unsay](https://devpost.com/software/unsay) inspired the idea of returning to prior decisions after the underlying facts change. The demo uses original synthetic records and a separate payout model.

Built with JavaScript, browser APIs and AI-assisted development using OpenAI Codex. The running agent uses local symbolic learning and a small text classifier. No hosted model or external runtime packages are required. [Lucide](https://lucide.dev/) supplies the icons under its [license](docs/assets/lucide-LICENSE.txt). [Inter](docs/assets/inter-LICENSE.txt) and [JetBrains Mono](docs/assets/jetbrains-mono-LICENSE.txt) are bundled from Fontsource under the SIL Open Font License. Playwright and Chromium were used for browser testing and capture, and FFmpeg for the silent, captioned video.
