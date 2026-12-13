import argparse
import json
import sys
from pathlib import Path

from .media import scan, subtitle_candidates
from .review import check, evaluate, propose, validate


def report(p, results):
    lines = ["# FilmHarness 离线审片", "", "帧号从 0 开始，区间含起点不含终点。待复核不代表通过。"]
    lines += ["", f'{p["fps"]} fps · {p["duration"]} 帧 · {p["duration"]/p["fps"]:.3f} 秒']
    if "cues" in p:
        lines += ["", "## 源视频画面变化候选", "", "帧间亮度差可能来自切镜、闪光或运动。"]
        for cue in p["cues"]:
            k = cue["frame"]
            lines.append(f'- 第 {k} 帧 · {k/p["fps"]:.3f} 秒 · 差值 {cue["score"]}')
    for r in results:
        label = "拒绝" if r["errors"] else "人工复核"
        lines += ["", f'## {r["cut"]} · {label}', ""]
        lines.extend("- 拒绝原因 " + e for e in r["errors"])
        lines.extend("- 待核对 " + e for e in r["pending"])
        for k in r["seams"]:
            lines.append(f"- 连播第 {k} 帧前后，核对手势、视线、道具位置与声音")
        for e in r["events"]:
            note = " 截断" if e["partial"] else ""
            a, b = e["range"]
            x, y = e["timeline"]
            lines.append(f'- {e["event"]} · {e["asset"]} {e["track"]} '
                         f'[{a},{b}) → [{x},{y}) · {e["observer"]} · {e["status"]}{note}')
    return "\n".join(lines) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(prog="filmharness")
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("scan", "review", "repair"):
        cmd = commands.add_parser(command)
        cmd.add_argument("input", type=Path)
        cmd.add_argument("-o", "--out", type=Path, required=True, help="新建输出目录")
        if command == "scan":
            cmd.add_argument("--srt", type=Path)
            cmd.add_argument("--phrase", help="在本地字幕中寻找暗号候选")
        if command == "repair":
            cmd.add_argument("--base", required=True)
            cmd.add_argument("--asset", required=True)
            cmd.add_argument("--offset", required=True, type=int, help="时间线帧减源帧")
    args = parser.parse_args(argv)
    try:
        if args.command == "scan":
            check(bool(args.srt) == bool(args.phrase), "--srt 和 --phrase 需同时提供")
            p = scan(args.input)
            if args.srt:
                subtitle_candidates(p, args.srt, args.phrase)
        else:
            p = json.loads(args.input.read_text(encoding="utf-8-sig"))
        validate(p)
        if args.command == "repair":
            base = next((c for c in p["cuts"] if c["id"] == args.base), None)
            check(base is not None, "未找到基线版本")
            trial = propose(p, base, args.asset, args.offset)
            check(trial, "未找到证据充分的单切点方案，请复核标注、对齐量或素材缺口")
            p["cuts"].append(trial)
            validate(p)
        results = [evaluate(p, c) for c in p["cuts"]]
        args.out.mkdir(parents=True, exist_ok=False)
        for filename, data in (("project", p), ("results", results)):
            (args.out / (filename + ".json")).write_text(
                json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (args.out / "evaluation_report.md").write_text(report(p, results), encoding="utf-8")
        for r in results:
            print(r["cut"], r["verdict"], "seams", r["seams"])
        if args.command == "scan":
            print("visual change candidates:", len(p["cues"]))
    except (ValueError, KeyError, TypeError, OSError, AttributeError) as exc:
        print(f"FilmHarness: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
