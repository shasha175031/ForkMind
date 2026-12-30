"""Read one visible Android quote for manual review. No taps or text input."""
import argparse
import re
import subprocess
import sys
import xml.etree.ElementTree as ET


APPS = {
    "xiaomei": ("小美", "com.meituan.android.beam"),
    "qianwen": ("千问", "com.aliyun.tongyi"),
}
MONEY = re.compile(
    r"[¥￥]\s*\d|\d\s*(?:元|块钱)|(?:实付|到手价|总计|合计|应付|总价)\s*[:：]?\s*\d"
)
PRIVATE = re.compile(
    r"电话|手机|验证码|地址|收货|收件|联系人|门牌|宿舍|室号|单元|栋|幢|"
    r"订单号|银行卡|支付密码|取餐码|提货码|登录|https?://|@|\d{3}[*•\s-]*\d{4}|"
    r"\d{3}[- ]\d{4}[- ]\d{4}|\d+\s*(?:号楼|室|楼|层)"
)
UNSAFE_MARKUP = re.compile(rb"<!DOCTYPE|<!ENTITY", re.IGNORECASE)


def quote_lines(raw: bytes, source: str) -> list[str]:
    """Keep short labels near a monetary amount, from the selected package only."""
    title, package = APPS[source]
    if len(raw) > 4_000_000 or UNSAFE_MARKUP.search(raw):
        raise ValueError("界面内容过大或格式异常，请改为手工录入。")
    start, end = raw.find(b"<hierarchy"), raw.rfind(b"</hierarchy>")
    if start == -1 or end < start:
        raise ValueError("没有读到界面树，请等报价卡片加载完成，仍失败可手工录入。")
    try:
        root = ET.fromstring(raw[start:end + len(b"</hierarchy>")].decode("utf-8"))
    except (ET.ParseError, UnicodeError):
        raise ValueError("界面树解析失败，请改为手工录入。") from None
    if root.tag != "hierarchy" or not len(root) or root[0].get("package") != package:
        raise ValueError(f"当前界面未匹配独立的{title} App。请打开对应报价页再试。")

    labels = []
    # Skip entire input/hidden/foreign subtrees, including nested labels.
    pending = list(reversed(root))
    while pending:
        node = pending.pop()
        if (node.get("package") != package or node.get("password") == "true"
                or node.get("editable") == "true" or node.get("visible-to-user") == "false"
                or node.get("class", "").endswith("EditText")):
            continue
        pending.extend(reversed(node))
        label = node.get("text", "").strip() or node.get("content-desc", "").strip()
        label = " ".join("".join(c if c.isprintable() else " " for c in label).split())
        if not label or len(label) > 280 or PRIVATE.search(label):
            continue
        if not labels or label != labels[-1]:
            labels.append(label)

    selected = set()
    for i, line in enumerate(labels):
        if MONEY.search(line) or line in {"¥", "￥", "元"}:
            selected.update(range(max(0, i - 4), min(len(labels), i + 5)))
    if not selected:
        raise ValueError("本屏没有可读价格，可能是图片或自绘卡片，请对照手机手工录入。")
    return [labels[i] for i in sorted(selected)]


def read_screen(serial: str = "") -> bytes:
    # Write the hierarchy to the remote terminal, never to a phone storage file.
    command = ["adb"] + (["-s", serial] if serial else [])
    command += ["shell", "-n", "-tt", "uiautomator", "dump", "/dev/tty"]
    try:
        result = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True,
                                timeout=15, check=True)
    except FileNotFoundError:
        raise ValueError("没有找到 adb，请安装 Android SDK Platform-Tools 并加入 PATH。") from None
    except subprocess.TimeoutExpired:
        raise ValueError("读取超时，请等待界面静止后重试或手工录入。") from None
    except (OSError, subprocess.CalledProcessError):
        raise ValueError("ADB 读取失败，请核对连接、调试授权及 --serial 选项。") from None
    return result.stdout


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="只读当前 Android 报价页，向终端输出价格附近的文字供人工核对。")
    parser.add_argument("--source", required=True, choices=tuple(APPS),
                        help="xiaomei 为小美，qianwen 为千问。请先自行打开报价页。")
    parser.add_argument("--serial", default="", help="连接多台设备时指定 adb 序列号")
    args = parser.parse_args(argv)
    try:
        lines = quote_lines(read_screen(args.serial), args.source)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 1
    print("仅供核对。请去除个人信息，每次只复制一份报价，确认总价包含配送和包装费。",
          file=sys.stderr)
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
