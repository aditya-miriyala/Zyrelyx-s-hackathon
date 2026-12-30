"""Compare historical payouts with expected amounts using synthetic data."""

from typing import Optional, Tuple


def reconcile(
    paid_cents: Optional[int],
    expected_cents: Optional[int],
    prior_adjustment_cents: Optional[int] = 0,
) -> Tuple[str, Optional[int]]:
    """Return a proposed change in cents. Credits are positive, debits negative."""
    if paid_cents is None or expected_cents is None or prior_adjustment_cents is None:
        return "review", None
    amounts = (paid_cents, expected_cents, prior_adjustment_cents)
    if any(type(amount) is not int for amount in amounts):
        raise TypeError("Amounts must be integer cents or None")

    delta = expected_cents - paid_cents - prior_adjustment_cents
    return ("unchanged" if delta == 0 else "proposed"), delta


def _usd(cents: Optional[int]) -> str:
    if cents is None:
        return "unknown"
    dollars, remainder = divmod(abs(cents), 100)
    sign = "-" if cents < 0 else ""
    return f"{sign}${dollars:,}.{remainder:02d}"


def main() -> None:
    print("ContractHeal demo | Synthetic payouts only. No balances change.")
    print("After fees, two sales earned $90 and $45. The buyer disputed the first")
    print("sale and won, leaving the creator entitled to $45 of the $135 paid.")
    print()
    for label, prior in [
        ("No previous correction", 0),
        ("Partial correction", -3_000),
        ("Already corrected", -9_000),
        ("Missing adjustment history", None),
    ]:
        status, delta = reconcile(13_500, 4_500, prior)
        print(f"{label:<27} prior {_usd(prior):>8}   {status:<10} change {_usd(delta)}")


if __name__ == "__main__":
    main()
