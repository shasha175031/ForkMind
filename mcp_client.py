"""One bounded local stdio session per read-only action."""
import json
from pathlib import Path
import subprocess
from time import monotonic

ROOT = Path(__file__).resolve().parent
ROUTES = {"total": "rank_local", "minutes": "rank_local", "rating": "rank_local",
          "missing": "check_local", "relax": "relax_local", "inquiry": "plan_inquiry"}


def call(action, text, data):
    name = ROUTES[action]
    args = {"request": text} if action == "inquiry" else {
        "rows": data["rows"], "limits": data["limits"]}
    if name == "rank_local":
        args["sort"] = action
    start = monotonic()
    requests = [
        {"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18",
         "capabilities": {}, "clientInfo": {"name": "ForkMind", "version": "1"}}},
        {"method": "notifications/initialized"},
        {"id": 2, "method": "tools/list"},
        {"id": 3, "method": "tools/call", "params": {"name": name, "arguments": args}},
    ]
    # The bundled server consumes newline-delimited requests synchronously.
    wire = "".join(json.dumps({"jsonrpc": "2.0", **m}, ensure_ascii=False)+"\n" for m in requests)
    try:
        p = subprocess.run(["node", "server.js", "--mcp"], cwd=ROOT, input=wire,
                           capture_output=True, encoding="utf-8", timeout=5, check=True)
    except (OSError, subprocess.SubprocessError) as exc:
        raise RuntimeError("无法启动 MCP，请检查 Node.js 或稍后重试") from exc
    messages = [json.loads(s) for s in p.stdout.splitlines()]
    if [r.get("id") for r in messages] != [1, 2, 3]:
        raise RuntimeError("MCP 响应序号异常")
    init, listing, reply = [r["result"] for r in messages]
    if init["protocolVersion"] != "2025-06-18" or not any(
            t["name"] == name and t["annotations"]["readOnlyHint"] for t in listing["tools"]):
        raise RuntimeError("MCP 只读工具不可用")
    if reply.get("isError"):
        raise RuntimeError("MCP 工具拒绝了输入，请检查报价和条件")
    value = json.loads(reply["content"][0]["text"])
    return {"tool": name, "value": value, "ms": round((monotonic()-start)*1000)}
