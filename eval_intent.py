"""Run against the configured local model. No platform calls."""
from backend import infer, resolve_sort
from time import monotonic

CASES = [
    ("鸡腿饭二十五块以内，半小时送到，越快越好", (25, 30, None, "minutes")),
    ("一杯奶茶", (None, None, None, "total")),
    ("鸡腿饭，预算20元，评分4.5以上，30分钟内送到", (20, 30, 4.5, "total")),
    ("冰美式，优先评分高的", (None, None, None, "rating")),
    ("汉堡，最多三十元，四十分钟内送到", (30, 40, None, "total")),
    ("两杯奶茶，合计不超过35块", (35, None, None, "total")),
]


if __name__ == "__main__":
    passed = raw = 0
    for text, expected in CASES:
        start = monotonic()
        try:
            result = infer(text)
        except (ValueError, KeyError, IndexError, TypeError, OSError) as error:
            print(text, "调用或格式错误", type(error).__name__)
            continue
        actual = tuple(result[k] for k in ("budget", "minutes", "rating", "sort"))
        raw += actual == expected
        actual = (*actual[:3], resolve_sort(text, result)["sort"])
        passed += actual == expected
        print(text, round((monotonic()-start)*1000), "ms",
              "OK" if actual == expected else f"期望 {expected} 实际 {actual}")
    print(f"原始模型 {raw}/{len(CASES)}")
    print(f"校验后整条匹配 {passed}/{len(CASES)}")
    raise SystemExit(passed != len(CASES))
