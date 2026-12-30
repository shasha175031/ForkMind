"""不联网、不读取真实令牌。"""
import io
import json
import os
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest.mock import patch

from connectors import mcd


class FakeResponse(io.BytesIO):
    def __init__(self, raw, status=200, kind="application/json"):
        super().__init__(raw)
        self.status = status
        self.headers = {"Content-Type": kind, "Mcp-Session-Id": "demo-session"}

    def getheader(self, key, default=None):
        return self.headers.get(key, default)


def response(seq, result):
    return FakeResponse(json.dumps({"jsonrpc": "2.0", "id": seq, "result": result}).encode())


@patch.dict(os.environ, {"MCD_MCP_TOKEN": "mock-only-token"})
class McdTest(unittest.TestCase):
    def setUp(self):
        fake = patch("connectors.mcd.http.client.HTTPSConnection")
        self.socket = fake.start()
        self.addCleanup(fake.stop)
        self.conn = self.socket.return_value
        self.requests = []
        self.conn.request.side_effect = lambda method, path, raw, headers: self.requests.append(
            (json.loads(raw), dict(headers)))

    def queue(self, *responses):
        self.conn.getresponse.side_effect = [
            response(1, {"protocolVersion": "2025-06-18"}),
            FakeResponse(b"", status=202), *responses,
        ]

    def test_paginate_and_filter(self):
        self.queue(response(2, {"tools": [{"name": "create-order"}], "nextCursor": "next"}),
                   response(3, {"tools": [{"name": "query-meals"}]}))
        client = mcd.Client(mcd.Transport())
        self.assertEqual(client.tools(), [{"name": "query-meals"}])
        self.assertEqual(self.requests[1][0]["method"], "notifications/initialized")
        self.assertEqual(self.requests[2][1]["Mcp-Session-Id"], "demo-session")
        self.assertEqual(self.requests[2][1]["MCP-Protocol-Version"], "2025-06-18")
        self.assertEqual(self.requests[3][0]["params"], {"cursor": "next"})

    def test_deny_mutations(self):
        self.queue()
        client = mcd.Client(mcd.Transport())
        for name in ["create-order", "cancel-order", "auto-bind-coupons", "unknown"]:
            with self.assertRaises(mcd.Failure):
                client.call(name, {})
        self.assertEqual(len(self.requests), 2)

    def test_sse_with_notification(self):
        events = (b': heartbeat\n\ndata: {"method":"notifications/progress"}\n\n'
                  b'data: {"jsonrpc":"2.0","id":2,\ndata: "result":{"content":[]}}\n\n')
        self.queue(FakeResponse(events, kind="text/event-stream; charset=utf-8"))
        self.assertEqual(mcd.Client(mcd.Transport()).call("calculate-price", {"count": 1}),
                         {"content": []})
        self.assertEqual(self.requests[2][0]["params"]["arguments"], {"count": 1})

    def test_redirect_denied_no_credentials_in_error(self):
        self.conn.getresponse.return_value = FakeResponse(b"mock-only-token", status=307)
        buf = io.StringIO()
        with redirect_stderr(buf):
            self.assertEqual(mcd.main(["tools"]), 1)
        self.assertIn("307", buf.getvalue())
        self.assertNotIn("mock-only-token", buf.getvalue())
        self.assertEqual(self.socket.call_count, 1)

    def test_cli_stdin(self):
        self.queue(response(2, {"content": [{"type": "text", "text": "mock-only-token"}]}))
        output = io.StringIO()
        with patch("sys.stdin", io.StringIO("{}")), redirect_stdout(output):
            self.assertEqual(mcd.main(["call", "delivery-query-addresses", "-"]), 0)
        self.assertNotIn("mock-only-token", output.getvalue())
        self.assertIn("content", json.loads(output.getvalue()))

    def test_missing_credentials(self):
        with patch.dict(os.environ, {}, clear=True), self.assertRaises(mcd.Failure):
            mcd.Transport()
        self.socket.assert_not_called()
