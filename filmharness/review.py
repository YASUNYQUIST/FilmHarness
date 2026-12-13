"""Frame-domain checks. No I/O, inference or access to expected verdicts."""
from graphlib import TopologicalSorter


def check(condition, message):
    if not condition:
        raise ValueError(message)


def integer(n):
    return type(n) is int and n >= 0


def name(s):
    return isinstance(s, str) and bool(s.strip())


def validate(p):
    check(isinstance(p, dict), "工程必须是 JSON 对象")
    for key in ("before", "cuts", "evidence", "defects"):
        check(isinstance(p[key], list), f"{key} 必须是列表")
    check(integer(p["fps"]) and p["fps"] > 0 and integer(p["duration"])
          and p["duration"] > 0, "fps 和 duration 必须是正整数")
    assets = p["assets"]
    check(isinstance(assets, dict) and assets and all(
        name(k) and integer(n) and n > 0 for k, n in assets.items()), "资产定义错误")
    tracks = p["tracks"]
    check(isinstance(tracks, dict) and set(tracks) == set(assets) and all(
        isinstance(v, list) and v and set(v) <= {"audio", "video"} for v in tracks.values()),
        "每项资产需声明可用轨道")
    req = p["required"]
    check(isinstance(req, dict) and all(name(k) and v in ("audio", "video")
                                       for k, v in req.items()), "required 需要事件与轨道")
    check(type(p.get("complete", False)) is bool, "complete 必须为布尔值")
    graph = TopologicalSorter()
    for a, b in p["before"]:
        check(a in req and b in req, "先后约束必须引用必留事件")
        graph.add(b, a)
    graph.prepare()
    for cue in p.get("cues", []):
        check(integer(cue["frame"]) and isinstance(cue["score"], (int, float)),
              "画面变化候选格式错误")

    def interval(row):
        a, b = row["range"]
        check(row["asset"] in assets and row["track"] in tracks[row["asset"]]
              and integer(a) and integer(b) and a < b <= assets[row["asset"]],
              f"轨道、资产或源范围无效 {row}")
        return b - a

    for group, key in (("evidence", "event"), ("defects", "issue")):
        for row in p[group]:
            interval(row)
            check(name(row[key]) and row.get("status") in ("confirmed", "candidate"),
                  "标注需名称及 confirmed 或 candidate 状态")
            check(name(row["observer"]), "标注缺少来源")
    seen = set()
    check(p["cuts"], "至少需要一版剪辑")
    for cut in p["cuts"]:
        cid = cut["id"]
        check(name(cid) and cid not in seen and
              (cut["parent"] is None or cut["parent"] in seen), "版本重复或父版本未定义")
        seen.add(cid)
        ids = set()
        for clip in cut["clips"]:
            length = interval(clip)
            check(name(clip["id"]) and clip["id"] not in ids, "片段标识重复或为空")
            ids.add(clip["id"])
            check(integer(clip["start"]) and clip["start"] + length <= p["duration"],
                  "片段超出时间线")
        for track in ("video", "audio"):
            end = 0
            for clip in track_clips(cut, track):
                check(clip["start"] >= end, f"{cid} {track} 同轨重叠")
                if track == "video":
                    check(clip["start"] == end, f"{cid} 画面有空隙")
                end = clip["start"] + interval(clip)
            check(track != "video" or end == p["duration"], f"{cid} 画面未覆盖全片")


def track_clips(cut, track):
    return sorted((c for c in cut["clips"] if c["track"] == track),
                  key=lambda c: c["start"])


def project(rows, clips):
    for c in clips:
        low, high = c["range"]
        offset = c["start"] - low
        for r in rows:
            if (r["asset"], r["track"]) != (c["asset"], c["track"]):
                continue
            start, end = r["range"]
            a, b = max(low, start), min(high, end)
            if a < b:
                yield {**r, "clip": c["id"], "timeline": [a + offset, b + offset],
                       "partial": a != start or b != end}


def evaluate(p, cut):
    """Caller validates the project once, before evaluating any cuts."""
    clips = cut["clips"]
    events = list(project(p["evidence"], clips))
    defects = list(project(p["defects"], clips))
    errors, pending, resolved = [], [], {}
    for d in defects:
        dest = errors if d["status"] == "confirmed" else pending
        x, y = d["timeline"]
        dest.append(f'{d["issue"]} @ [{x},{y}) ({d["clip"]})')
    for event, track in p["required"].items():
        hits = [r for r in events if r["event"] == event and r["track"] == track]
        if not hits:
            if p.get("complete", False):
                errors.append(f"缺少必留事件 {event}")
            else:
                pending.append(f"标注不足 {event}")
        elif len(hits) != 1 or hits[0]["partial"] or hits[0]["status"] != "confirmed":
            pending.append(f"事件截断、重复或未确认 {event}")
        else:
            resolved[event] = hits[0]["timeline"]
    for a, b in p["before"]:
        if a in resolved and b in resolved and resolved[a][1] > resolved[b][0]:
            errors.append(f"顺序冲突 {a} → {b}")
    if not p.get("complete", False):
        pending.append("标注未声明完整，检查遗漏")
    seams = [c["start"] for c in track_clips(cut, "video")[1:]]
    return {"cut": cut["id"], "verdict": "reject" if errors else "review",
            "errors": errors, "pending": pending, "seams": seams,
            "events": events, "defects": defects}


def propose(p, base, asset, offset):
    """Keep the base head and original sound. Source frame = timeline - offset."""
    video = track_clips(base, "video")
    check(len(video) == 1, "首版提案仅支持单画面片段的基线")
    check(asset in p["assets"] and "video" in p["tracks"][asset]
          and asset != video[0]["asset"], "需要另一条已登记画面素材")
    check(p["required"], "提案需要明确的必留事件")
    n = p["duration"]
    check(n - offset <= p["assets"][asset], "备选素材不足以覆盖片尾")
    head = video[0]
    audio = track_clips(base, "audio")
    cid = base["id"] + "-repair"
    check(all(c["id"] != cid for c in p["cuts"]), "提案版本已存在")
    tail_id = "replacement"
    while tail_id in {c["id"] for c in base["clips"]}:
        tail_id += "_"
    # Prefer the longest original prefix among feasible edits.
    for k in range(n - 1, max(0, offset - 1), -1):
        start = head["range"][0]
        trial = {"id": cid, "parent": base["id"], "clips": [
            {**head, "range": [start, start + k]},
            {"id": tail_id, "asset": asset, "track": "video",
             "start": k, "range": [k - offset, n - offset]}, *audio]}
        result = evaluate(p, trial)
        if not result["errors"] and not result["pending"]:
            return trial
    return None
