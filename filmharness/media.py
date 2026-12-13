"""Optional offline media adapter. Keep observations distinct from story facts."""
import hashlib
import re
from fractions import Fraction
from pathlib import Path

from .review import check


def subtitle_candidates(project, path, phrase):
    """A text match is a hint, not proof of audible speech."""
    check(project["media"]["source"]["has_audio"], "视频无音轨")
    check(phrase.strip(), "暗号不能为空")
    pattern = r"(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})"
    fps = project["fps"]
    project["required"]["code"] = "audio"

    def millis(values):
        h, m, s, ms = map(int, values)
        return ((h * 60 + m) * 60 + s) * 1000 + ms

    for block in re.split(r"\n\s*\n", Path(path).read_text(encoding="utf-8-sig").strip()):
        lines = block.splitlines()
        check(len(lines) >= 3 and lines[0].isdigit(), "需要带序号的标准 SRT")
        match = re.fullmatch(pattern + r"\s*-->\s*" + pattern, lines[1].strip())
        check(match, f"无法识别字幕时间 {lines[1]}")
        if phrase in "".join(lines[2:]):
            a, b = millis(match.groups()[:4]), millis(match.groups()[4:])
            check(b > a, "字幕时间倒置")
            project["evidence"].append({
                "event": "code", "track": "audio", "asset": "source",
                "range": [a * fps // 1000, (b * fps + 999) // 1000],
                "observer": f"srt:{Path(path).name}#{lines[0]}", "status": "candidate",
                "text": phrase})


def scan(path):
    try:
        import av
    except ImportError as exc:
        raise ValueError("视频扫描需要 PyAV，请按 README 安装 media 依赖") from exc
    path = Path(path)
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    cues = []
    previous = origin = None
    count = 0
    with av.open(path) as container:
        check(container.streams.video, "没有视频轨")
        stream = container.streams.video[0]
        rate = stream.average_rate
        check(rate and rate.denominator == 1 and rate > 0,
              "首版只支持整数帧率，请先转换为恒帧率")
        fps = rate.numerator
        audio = bool(container.streams.audio)
        if audio:
            sound = container.streams.audio[0]
            check(sound.start_time is not None and stream.start_time is not None
                  and sound.start_time * Fraction(sound.time_base.numerator, sound.time_base.denominator)
                  == stream.start_time * Fraction(stream.time_base.numerator, stream.time_base.denominator),
                  "音视频起点不同或未知，请先对齐")
        for frame in container.decode(stream):
            check(frame.pts is not None, "源帧缺少时间戳")
            pts = frame.pts * Fraction(frame.time_base.numerator, frame.time_base.denominator)
            if origin is None:
                origin = pts
            check(abs((pts - origin) * fps - count) < 0.1,
                  f"第 {count} 帧时间戳与恒帧率不符")
            thumb = frame.reformat(width=64, height=36, format="gray")
            plane = thumb.planes[0]
            raw = bytes(plane)
            gray = b"".join(raw[i * plane.line_size:i * plane.line_size + 64]
                            for i in range(36))
            if previous is not None:
                delta = sum(abs(a - b) for a, b in zip(previous, gray)) / (255 * len(gray))
                if delta >= 0.25:
                    cues.append({"frame": count, "kind": "visual_change",
                                 "score": round(delta, 4)})
            previous = gray
            count += 1
    check(count > 0, "没有可解码画面")
    clips = [{"id": track, "asset": "source", "track": track,
              "range": [0, count], "start": 0}
             for track in (["video", "audio"] if audio else ["video"])]
    return {"fps": fps, "duration": count, "assets": {"source": count},
            "tracks": {"source": [c["track"] for c in clips]},
            "media": {"source": {"filename": path.name, "sha256": digest,
                                 "has_audio": audio, "origin_seconds": float(origin)}},
            "complete": False, "required": {}, "before": [], "evidence": [],
            "defects": [], "cues": cues,
            "cuts": [{"id": "import", "parent": None, "clips": clips}]}
