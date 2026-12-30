# ContractHeal

A payout bug can leave creators with the wrong balance long after the code is fixed. ContractHeal aims to identify those payments, account for corrections already made and prepare the remaining adjustments for review.

## Run the offline demo

Use Python 3.9 or later. The demo uses only the standard library and synthetic data.

```sh
python -m contractheal.demo
python -m unittest discover -s tests -v
```

## Example

A creator received $135 for two sales. After a lost dispute, the correct payout was $45. The outstanding adjustment depends on what support has already done.

| Prior adjustment | Result | Proposed change |
| ---: | --- | ---: |
| $0 | Propose a correction | −$90 |
| −$30 | Propose the remaining correction | −$60 |
| −$90 | Leave the record unchanged | $0 |
| Unknown | Request manual review | Undetermined |

Amounts use integer cents. A positive adjustment credits the creator and a negative one represents a proposed debit. The demo never changes balances or contacts a payment service.

## Scope

This first version compares an actual payout, a supplied expected payout and a prior adjustment. It assumes the caller has matched these amounts to the same transaction. The expected amount must come from an independent source.

Planned work includes testing proposed code fixes against historical rules, replaying payout events and recording human-approved corrections exactly once.
