"""ForkMind 美团跑腿帮买查价。默认离线，永不传递提交开关。"""
import argparse
from decimal import Decimal
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


def _text(value):
    if not isinstance(value, str) or not value.strip() or not value.isprintable():
        raise ValueError
    if "--" in value or value.strip().startswith("-"):
        raise ValueError
    return value.strip()


def _address(data):
    if not isinstance(data, dict) or set(data) != {"address", "lat", "lng", "cityId", "phone"}:
        raise ValueError
    for key, limit in (("lat", 90_000_000), ("lng", 180_000_000), ("cityId", 999999)):
        if type(data[key]) is not int or not 0 < data[key] <= limit:
            raise ValueError
    if not re.fullmatch(r"1[0-9]{2}(?:[0-9]{4}|\*{4})[0-9]{4}", _text(data["phone"])):
        raise ValueError
    return dict(data, address=_text(data["address"]), houseNumber="", name="")


def preview_args(data):
    """只接受帮买餐饮的结构化输入，禁止自由拼接命令行。"""
    if not isinstance(data, dict) or set(data) - {"sender", "recipient", "detail", "kg"}:
        raise ValueError
    recipient = _address(data.get("recipient"))
    nearby = "sender" not in data
    sender = recipient if nearby else _address(data["sender"])
    weight = data.get("kg", 1)
    if type(weight) is not int or weight < 1:
        raise ValueError
    goods = {"goodsName": "餐饮", "goodsWeight": weight, "goodTypes": [2], "goodTypeNames": ["餐饮"]}
    return [
        "preview_and_submit", "--business-type", "2", "--business-type-tag", "1" if nearby else "0",
        "--sender", json.dumps(sender, ensure_ascii=False),
        "--recipient", json.dumps(recipient, ensure_ascii=False),
        "--goods", json.dumps(goods, ensure_ascii=False),
        "--purchase-detail", _text(data.get("detail")),
    ]


def extract_fee(output):
    """文档未规定响应格式。仅接受明确单位、唯一金额，绝不直接转发原始响应。"""
    if re.search(r"AUTH_FAILED|AUTH_REQUIRED|失败|错误|已变动", output):
        raise ValueError
    amounts = set()
    try:
        parsed = json.loads(output, parse_float=Decimal)
    except json.JSONDecodeError:
        parsed = None
    if isinstance(parsed, dict):
        for obj in (parsed, parsed.get("data")):
            if not isinstance(obj, dict):
                continue
            if obj.get("status") in ("error", "failed") or obj.get("success") is False:
                raise ValueError
            if str(obj.get("code", 0)) not in ("0", "200"):
                raise ValueError
            for key in ("deliveryFeeYuan", "deliveryFeeFen", "配送费", "跑腿费", "deliveryFee"):
                if key not in obj:
                    continue
                amount = str(obj[key]).strip()
                if key == "deliveryFeeFen" and re.fullmatch(r"[0-9]{1,6}", amount):
                    amounts.add(Decimal(amount) / 100)
                elif re.fullmatch(r"[0-9]{1,4}(?:\.[0-9]{1,2})?", amount.strip("¥￥元 ")):
                    if key == "deliveryFeeYuan" or amount.startswith(("¥", "￥")) or amount.endswith("元"):
                        amounts.add(Decimal(amount.strip("¥￥元 ")))
    elif parsed is None:
        for line in output.splitlines():
            match = re.fullmatch(
                r"[💰 *]*(?:配送费|跑腿费)[* ：:]*([¥￥]?)\s*([0-9]{1,4}(?:\.[0-9]{1,2})?)\s*(元?)[ *]*",
                line.strip(),
            )
            if match and (match[1] or match[3]):
                amounts.add(Decimal(match[2]))
    if len(amounts) != 1:
        raise ValueError
    return amounts.pop()


def live_preview(data):
    args = preview_args(data)
    folder = os.environ.get("PAOTUI_SKILL_DIR")
    node = shutil.which("node")
    if not folder or not node or not os.environ.get("MCP_ACCESS_TOKEN"):
        raise RuntimeError
    script = Path(folder).expanduser().resolve() / "paotui.js"
    if not script.is_file():
        raise RuntimeError
    env = {k: os.environ[k] for k in ("HOME", "PATH", "TMPDIR", "LANG", "MCP_ACCESS_TOKEN") if k in os.environ}
    result = subprocess.run(
        [node, str(script), *args], cwd=script.parent, env=env, shell=False,
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        check=True, timeout=30, encoding="utf-8",
    )
    return extract_fee(result.stdout)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--input", type=Path, help="本地私有 JSON 文件，格式见 connectors/PAOTUI.md")
    parser.add_argument("--preview-live", action="store_true", help="向已授权的官方 Skill 发送资料，请求一次真实费用预览")
    opts = parser.parse_args(argv)
    if not opts.input and opts.preview_live:
        parser.error("真实预览需要 --input 指定本人核对过的文件。")
    try:
        data = json.loads(opts.input.read_text(encoding="utf-8")) if opts.input else None
        if opts.input:
            preview_args(data)
    except (OSError, ValueError, RecursionError):
        print("无法读取输入或格式不符。请查阅 connectors/PAOTUI.md。", file=sys.stderr)
        return 2
    if not opts.preview_live:
        mode = "示例" if not opts.input else ("指定购买地点" if "sender" in data else "就近购买")
        print(f"离线演练 · {mode} · 餐饮帮买 · 地址、电话与商品明细已隐藏。未联网，未获取报价。")
        return 0
    try:
        fee = live_preview(data)
    except RuntimeError:
        print("请检查官方 Skill 目录、Node.js 和本地授权。", file=sys.stderr)
        return 2
    except (OSError, subprocess.SubprocessError, ValueError):
        print("预览失败或未能确认唯一的跑腿费。请在美团官方预览卡片核对金额。", file=sys.stderr)
        return 1
    print(f"跑腿费 ¥{fee:.2f}，商品费用另计。请在「真实比价」中手动录入。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
