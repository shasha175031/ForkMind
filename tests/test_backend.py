import unittest
from unittest.mock import patch
import json
import backend


class IntentTests(unittest.TestCase):
    def setUp(self):
        self.intent = dict(budget=25, minutes=30, rating=None, sort="minutes")

    def test_schema(self):
        self.assertEqual(backend.validate(self.intent), self.intent)
        for bad in [dict(minutes=0), dict(minutes=1.2), dict(rating=6),
                    dict(sort="pay"), dict(budget=True), dict(budget=-1),
                    dict(budget=float("nan")), dict(order=True)]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                backend.validate({**self.intent, **bad})

    def test_missing(self):
        with self.assertRaises(ValueError):
            backend.validate({})

    @patch("backend.build_opener")
    def test_transports(self, opener):
        reply = {"message": {"content": json.dumps(self.intent)}}
        for port, body in [(None, reply), ("11538", {"choices": [reply]})]:
            with patch.object(backend, "LLAMA_PORT", port):
                opener.return_value.open.return_value.__enter__.return_value.read.return_value = json.dumps(body)
                self.assertEqual(backend.infer("鸡腿饭"), self.intent)

    def test_explicit_preference(self):
        initial = {**self.intent, "sort": "total"}
        self.assertEqual(backend.resolve_sort("越快越好", initial)["sort"], "minutes")
        for text in ("不是越快越好", "越快越好或越便宜越好", "喝奶茶"):
            self.assertEqual(backend.resolve_sort(text, initial), initial)

class AgentTests(unittest.TestCase):
    def setUp(self):
        self.body = {"priority": "minutes", "options": ["minutes", "finish"],
                     "history": ["total → 18.80"]}

    @patch("backend.generate", return_value={"action": "minutes"})
    def test_observations(self, gen):
        self.assertEqual(backend.decide("鸡腿饭", self.body), "minutes")
        self.assertIn("18.80", gen.call_args.args[0])

    @patch("backend.generate", return_value={"action": "inquiry"})
    def test_invalid_selection(self, gen):
        with self.assertRaises(ValueError):
            backend.decide("鸡腿饭", self.body)

    @patch("backend.generate")
    def test_reject_unsafe_or_excessive_requests(self, gen):
        for update in ({"options": ["pay"]}, {"options": []}, {"history": ["x"]*5},
                       {"options": ["total", "total"]}):
            with self.assertRaises(ValueError):
                backend.decide("test", {**self.body, **update})
        gen.assert_not_called()
