import unittest

from contractheal.demo import reconcile


class ReconcileTests(unittest.TestCase):
    def test_disputed_sale(self):
        self.assertEqual(reconcile(13_500, 4_500), ("proposed", -9_000))

    def test_partial_debit(self):
        self.assertEqual(reconcile(13_500, 4_500, -3_000), ("proposed", -6_000))

    def test_prior_correction(self):
        self.assertEqual(reconcile(13_500, 4_500, -9_000), ("unchanged", 0))

    def test_underpayment_with_partial_credit(self):
        self.assertEqual(reconcile(4_500, 13_500, 3_000), ("proposed", 6_000))

    def test_unknown_amounts_require_review(self):
        for row in [(None, 100, 0), (100, None, 0), (100, 100, None)]:
            with self.subTest(row=row):
                self.assertEqual(reconcile(*row), ("review", None))

    def test_amounts_must_be_integer_cents(self):
        for invalid in [0.1, True, "100"]:
            with self.subTest(invalid=invalid), self.assertRaises(TypeError):
                reconcile(100, invalid)


if __name__ == "__main__":
    unittest.main()
