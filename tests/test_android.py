"""Synthetic Android screens only. No Android tools or hardware required."""
import io
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest.mock import patch

from connectors import android


def screen(content, package="com.meituan.android.beam"):
    return (f'<?xml version="1.0"?><hierarchy><node package="{package}">'
            + content.replace('<node ', f'<node package="{package}" ')
            + '</node></hierarchy>\r\nUI hierchary dumped to: /dev/tty').encode()


class AndroidQuoteTests(unittest.TestCase):
    def test_only_context_around_price(self):
        raw = screen('<node text="较远的聊天"/><node text="门店"/><node text="鸡饭"/>'
                     '<node content-desc="大份"/><node text="4.8分"/><node text="实付￥24.50"/>'
                     '<node text="实付￥24.50"/><node text="约30分钟"/>')
        self.assertEqual(android.quote_lines(raw, "xiaomei"),
                         ["门店", "鸡饭", "大份", "4.8分", "实付￥24.50", "约30分钟"])

    def test_skip_private_fields_and_other_apps(self):
        raw = screen('<node text="收货地址 1号楼"/><node text="138****0000"/>'
                     '<node password="true" text="私密值"/>'
                     '<node class="android.widget.EditText"><node text="未发出的输入"/></node>'
                     '<node visible-to-user="false" text="不可见"/>'
                     '<node text="商品价格 19元"/><node text="其他应用"/>',
                     "com.aliyun.tongyi")
        raw = raw.replace(b'com.aliyun.tongyi" text="' + "其他应用".encode(),
                          b'com.android.systemui" text="' + "其他应用".encode())
        self.assertEqual(android.quote_lines(raw, "qianwen"), ["商品价格 19元"])
        with self.assertRaisesRegex(ValueError, "未匹配"):
            android.quote_lines(raw, "xiaomei")

    def test_unavailable_screen(self):
        for raw in (b"no UI", b"<hierarchy><node></hierarchy>",
                    b"<!DOCTYPE x><hierarchy></hierarchy>", screen('<node text="无价格"/>')):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                android.quote_lines(raw, "xiaomei")

    @patch("connectors.android.subprocess.run")
    def test_one_read_only_command(self, run):
        run.return_value.stdout = screen('<node text="合计 21.50"/>')
        out = io.StringIO()
        with redirect_stdout(out), redirect_stderr(io.StringIO()):
            self.assertEqual(android.main(["--source", "xiaomei", "--serial", "demo"]), 0)
        self.assertEqual(out.getvalue(), "合计 21.50\n")
        self.assertEqual(run.call_count, 1)
        self.assertEqual(run.call_args.args[0],
                         ["adb", "-s", "demo", "shell", "-n", "-tt", "uiautomator", "dump", "/dev/tty"])
