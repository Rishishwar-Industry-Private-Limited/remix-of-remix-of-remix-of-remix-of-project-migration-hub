import unittest

from catalog_safety import assert_unredacted


class CatalogSafetyTests(unittest.TestCase):
    def test_rejects_broken_form_reservation_definition(self):
        with self.assertRaises(ValueError):
            assert_unredacted({"funcs": [{"def": "WHERE form_key=[REDACTED]"}]})

    def test_rejects_broken_role_update_definition(self):
        with self.assertRaises(ValueError):
            assert_unredacted({"def": "SET designation=[REDACTED]"})

    def test_preserves_complete_structure_unchanged(self):
        source = {"funcs": [{"def": "WHERE form_key = _form_key"}]}
        before = repr(source)
        assert_unredacted(source)
        self.assertEqual(repr(source), before)


if __name__ == "__main__":
    unittest.main()