"""麦当劳中国 MCP 的只读命令行客户端。仅依赖 Python 标准库。"""
import argparse
import http.client
import json
import os
import sys


HOST = "mcp.mcd.cn"
VERSIONS = ("2025-06-18", "2025-03-26")
MAX_BYTES = 4 * 1024 * 1024
READ_ONLY = frozenset({
    "delivery-query-addresses", "delivery-query-stores", "query-nearby-stores",
    "query-meals", "query-meal-detail", "query-store-coupons",
    "list-nutrition-foods", "calculate-price",
})


class Failure(Exception):
    """错误内容可直接向用户展示，不包含服务端原文。"""


def decode(response, request_id):
    """读普通 JSON 或 SSE，忽略通知，收到对应的 JSON-RPC 响应即停止。"""
    kind = response.getheader("Content-Type", "").split(";")[0].strip().lower()
    if kind == "application/json":
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise Failure("响应过大。")
        return json.loads(raw)
    if kind != "text/event-stream":
        raise Failure("预期 JSON 或 SSE 响应。")
    remaining, lines = MAX_BYTES, []
    while remaining > 0:
        line = response.readline(remaining + 1)
        remaining -= len(line)
        if remaining < 0:
            break
        data = line.rstrip(b"\r\n")
        if data.startswith(b"data:"):
            lines.append(data[5:].lstrip(b" "))
        elif not data and lines:
            event = json.loads(b"\n".join(lines))
            lines.clear()
            if isinstance(event, dict) and event.get("id") == request_id:
                return event
        if not line:
            break
    raise Failure("未收到完整的工具响应或响应过大。")


class Transport:
    def __init__(self):
        token = os.getenv("MCD_MCP_TOKEN", "").strip()
        if not token or not token.isascii() or not token.isprintable() or " " in token:
            raise Failure("请在本机设置有效的 MCD_MCP_TOKEN。")
        self.headers = {
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }

    def post(self, payload):
        # 固定 HTTPS 目的地，http.client 不跟随重定向。
        connection = http.client.HTTPSConnection(HOST, timeout=20)
        try:
            body = json.dumps(payload, allow_nan=False).encode()
            connection.request("POST", "/", body, self.headers)
            response = connection.getresponse()
            if response.status not in (200, 202):
                hint = {401: "请检查令牌。", 403: "请核对权限。", 429: "稍后再试。"}
                raise Failure("HTTP %d。%s" % (response.status, hint.get(response.status, "")))
            if "id" not in payload:
                return None
            if payload["method"] == "initialize":
                session_id = response.getheader("Mcp-Session-Id")
                if session_id and session_id.isascii() and session_id.isprintable():
                    self.headers["Mcp-Session-Id"] = session_id
            return decode(response, payload["id"])
        finally:
            connection.close()


class Client:
    def __init__(self, transport):
        self.transport = transport
        self.sequence = 0
        info = self._rpc("initialize", {
            "protocolVersion": VERSIONS[0], "capabilities": {},
            "clientInfo": {"name": "ForkMind", "version": "1.0"},
        })
        version = info.get("protocolVersion")
        if version not in VERSIONS:
            raise Failure("服务端 MCP 版本不兼容。")
        self.transport.headers["MCP-Protocol-Version"] = version
        self.transport.post({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def _rpc(self, method, params):
        self.sequence += 1
        reply = self.transport.post({
            "jsonrpc": "2.0", "method": method, "id": self.sequence, "params": params,
        })
        if not isinstance(reply, dict) or reply.get("id") != self.sequence:
            raise Failure("响应编号不匹配。")
        if "error" in reply or not isinstance(reply.get("result"), dict):
            raise Failure("MCP 请求失败，请核对权限、工具名称与参数。")
        return reply["result"]

    def tools(self, name=None):
        results, params = [], {}
        for _ in range(20):
            page = self._rpc("tools/list", params)
            for item in page.get("tools", []):
                if item["name"] in READ_ONLY and (not name or item["name"] == name):
                    results.append(item)
            cursor = page.get("nextCursor")
            if not cursor:
                return results
            params = {"cursor": cursor}
        raise Failure("工具分页过多，已停止。")

    def call(self, name, arguments):
        if name not in READ_ONLY:
            raise Failure("只允许白名单内的查询和试算。")
        if not isinstance(arguments, dict):
            raise Failure("工具参数必须是 JSON 对象。")
        result = self._rpc("tools/call", {"name": name, "arguments": arguments})
        if result.get("isError"):
            raise Failure("工具执行失败，请用 tools 核对参数、门店和权限。")
        return result


def main(argv=None):
    parser = argparse.ArgumentParser(description="麦当劳中国 MCP 只读查询。令牌由 MCD_MCP_TOKEN 提供。")
    commands = parser.add_subparsers(dest="command", required=True)
    listing = commands.add_parser("tools", help="列出可用只读工具和参数定义")
    listing.add_argument("name", nargs="?", choices=sorted(READ_ONLY))
    invoke = commands.add_parser("call", help="只读调用，输出 MCP 结果 JSON")
    invoke.add_argument("name", choices=sorted(READ_ONLY))
    invoke.add_argument("arguments", nargs="?", default="{}", help="JSON 对象，传 - 从标准输入读取")
    args = parser.parse_args(argv)
    try:
        if args.command == "tools":
            result = Client(Transport()).tools(args.name)
        else:
            raw = sys.stdin.read() if args.arguments == "-" else args.arguments
            try:
                arguments = json.loads(raw)
            except ValueError:
                raise Failure("请输入合法的 JSON 对象。") from None
            if not isinstance(arguments, dict):
                raise Failure("工具参数必须是 JSON 对象。")
            result = Client(Transport()).call(args.name, arguments)
        # 仅向调用者返回查询结果，不写日志；避免服务端反射凭证。
        output = json.dumps(result, ensure_ascii=False, indent=2)
        print(output.replace(os.environ["MCD_MCP_TOKEN"].strip(), "[REDACTED]"))
        return 0
    except Failure as exc:
        print(str(exc), file=sys.stderr)
    except (OSError, http.client.HTTPException):
        print("连接麦当劳 MCP 失败，请检查网络或稍后重试。", file=sys.stderr)
    except (ValueError, TypeError, KeyError):
        print("响应或参数格式有误。", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
