from contextlib import redirect_stdout, redirect_stderr
from decimal import Decimal
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from connectors import paotui


class PaotuiTest(unittest.TestCase):
    def setUp(self):
        self.address = dict(address="测试地点", phone="139****0000", lat=23129000, lng=113264000, cityId=440100)
        self.data = dict(recipient=self.address, detail="测试饮品一杯")

    def test_two_purchase_modes(self):
        args = paotui.preview_args(self.data)
        self.assertEqual(args[args.index("--business-type-tag") + 1], "1")
        self.assertEqual(args[args.index("--sender") + 1], args[args.index("--recipient") + 1])
        args = paotui.preview_args(dict(self.data, sender=dict(self.address, address="测试店")))
        self.assertEqual(args[args.index("--business-type-tag") + 1], "0")
        self.assertEqual(json.loads(args[args.index("--sender") + 1])["address"], "测试店")

    def test_no_extra_flags(self):
        for extra in ({"detail": "--confirm"}, {"detail": "饮料 --confirm"}, {"confirm": True},
                      {"recipient": dict(self.address, address="--confirm")}, {"kg": False}):
            with self.assertRaises(ValueError):
                paotui.preview_args(dict(self.data, **extra))

    def test_explicit_fee_units(self):
        self.assertEqual(paotui.extract_fee('{"data":{"deliveryFeeFen":950}}'), Decimal("9.50"))
        self.assertEqual(paotui.extract_fee("💰 配送费：¥9.50"), Decimal("9.50"))
        for value in ('{"deliveryFee":950}', "配送费 8元\n跑腿费 9元", "配送费 100", "失败：配送费 9元"):
            with self.assertRaises(ValueError):
                paotui.extract_fee(value)

    @patch("connectors.paotui.subprocess.run")
    @patch("connectors.paotui.shutil.which", return_value="/example/node")
    def test_cli_offline_and_mocked_preview(self, _which, run):
        with TemporaryDirectory() as directory:
            file = Path(directory) / "input.json"
            file.write_text(json.dumps(self.data), encoding="utf-8")
            (Path(directory) / "paotui.js").touch()
            opts = ["--input", str(file)]
            output = StringIO()
            with patch.dict("os.environ", PAOTUI_SKILL_DIR=directory, MCP_ACCESS_TOKEN="mock-secret"), \
                    redirect_stdout(output), redirect_stderr(output):
                self.assertEqual(paotui.main(opts), 0)
                run.assert_not_called()
                run.return_value.stdout = '{"deliveryFee":"¥7.80","debug":"mock-secret"}'
                self.assertEqual(paotui.main(opts + ["--preview-live"]), 0)
                run.assert_called_once()
                args = run.call_args.args[0]
                self.assertNotIn("--confirm", args)
                self.assertNotIn("mock-secret", str(args))
                self.assertFalse(run.call_args.kwargs["shell"])
                self.assertIn("7.80", output.getvalue())
                for word in ("mock-secret", "测试地点", "139****0000", "测试饮品"):
                    self.assertNotIn(word, output.getvalue())
