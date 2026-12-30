import subprocess
import unittest
from unittest.mock import patch
from mcp_client import call


class LocalTools(unittest.TestCase):
    def setUp(self):
        self.data = {"rows": [{"total": p, "minutes": m, "rating": 4.5}
                              for p, m in [(18.8, 26), (21.9, 19), (None, 5)]],
                     "limits": {"budget": 25, "minutes": 30, "rating": None}}

    def test_stdio(self):
        for action, expected in [("minutes", {"id": 1}), ("total", {"id": 0}), ("missing", [2])]:
            self.assertEqual(call(action, "饭", self.data)["value"], expected)
        self.data["limits"].update(budget=20, minutes=20)
        self.assertEqual({r["id"] for r in call("relax", "饭", self.data)["value"]}, {0, 1})

    def test_block(self):
        with self.assertRaises(KeyError):
            call("pay", "饭", self.data)
        self.data["rows"][0]["total"] = -1
        with self.assertRaises(RuntimeError):
            call("total", "饭", self.data)

    @patch("mcp_client.subprocess.run", side_effect=subprocess.TimeoutExpired("node", 5))
    def test_timeout(self, run):
        with self.assertRaises(RuntimeError):
            call("missing", "饭", self.data)
