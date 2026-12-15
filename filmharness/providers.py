"""Video providers. No requests are made on import or when building quotes."""
from dataclasses import dataclass
from pathlib import Path
import re
from urllib.parse import urlsplit

import httpx

MODEL = "wan2.7-t2v-2026-06-12"
PRICES = {"720P": 60, "1080P": 100}  # CNY fen / output second, Beijing
MAX_BYTES = 512 * 1024**2


class ProviderError(Exception):
    """A sanitized message safe to include in the local job log."""


@dataclass(frozen=True)
class Remote:
    state: str
    url: str = ""


class Wan:
    def __init__(self, workspace: str, key: str, transport=None):
        if not re.fullmatch(r"[a-zA-Z0-9-]{1,63}", workspace) or not key.strip():
            raise ProviderError("请配置北京业务空间和 API Key")
        self.base = f"https://{workspace}.cn-beijing.maas.aliyuncs.com/api/v1"
        self.key = key
        self.transport = transport

    def _request(self, path, payload=None):
        headers = {"Authorization": "Bearer " + self.key}
        with httpx.Client(transport=self.transport, timeout=30, follow_redirects=False) as client:
            if payload is not None:
                headers["X-DashScope-Async"] = "enable"
                res = client.post(self.base + path, json=payload, headers=headers)
            else:
                res = client.get(self.base + path, headers=headers)
            if res.status_code >= 300:
                raise ProviderError(f"百炼返回 HTTP {res.status_code}，请核对控制台")
            return res.json()["output"]

    def submit(self, spec):
        payload = {
            "model": MODEL,
            "input": {"prompt": spec["prompt"]},
            "parameters": {key: spec[key] for key in ("resolution", "ratio", "duration")}
                          | {"prompt_extend": False, "watermark": True},
        }
        output = self._request("/services/aigc/video-generation/video-synthesis", payload)
        task = output["task_id"]
        if not valid_task(task):
            raise ProviderError("未取得有效的任务回执")
        return task

    def query(self, task):
        if not valid_task(task):
            raise ProviderError("任务编号无效")
        data = self._request("/tasks/" + task)
        if data.get("task_id") != task:
            raise ProviderError("回执与任务编号不一致")
        return Remote(data["task_status"], data.get("video_url", ""))

    def download(self, url, path):
        # Never reuse the API Authorization header for a signed object URL.
        parsed = urlsplit(url)
        if (parsed.scheme != "https" or parsed.username is not None
                or parsed.port not in (None, 443)
                or not re.fullmatch(r"[a-z0-9-]+\.oss[-.][a-z0-9.-]+\.aliyuncs\.com",
                                    parsed.hostname or "")):
            raise ProviderError("返回的下载域名不在 OSS 白名单，请从百炼控制台取回")
        with httpx.Client(transport=self.transport, timeout=60, follow_redirects=False) as client:
            with client.stream("GET", url) as res:
                if res.status_code != 200:
                    raise ProviderError("视频取回失败，请检查结果有效期")
                with path.open("wb") as dest:
                    for chunk in res.iter_bytes(1024 * 256):
                        if dest.tell() + len(chunk) > MAX_BYTES:
                            raise ProviderError("视频超过 512 MB")
                        dest.write(chunk)
                    if not dest.tell():
                        raise ProviderError("视频为空")


def valid_task(task):
    return isinstance(task, str) and bool(re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", task))


def render_test_pattern(path: Path, spec):
    """A silent 24 fps alignment chart, not a generative model."""
    import av
    width, height = {"16:9": (640, 360), "9:16": (360, 640), "1:1": (480, 480)}[spec["ratio"]]
    frames = spec["duration"] * 24
    with av.open(path, "w", format="mp4") as out:
        stream = out.add_stream("libx264", rate=24)
        ctx = stream.cctx if hasattr(stream, "cctx") else stream.codec_context
        ctx.width, ctx.height, ctx.pix_fmt = width, height, "yuv420p"
        ctx.options = {"preset": "ultrafast", "crf": "18"}
        colors = [(165, 96, 83), (125, 146, 90), (91, 163, 121), (72, 152, 147)]
        for i in range(frames):
            frame = av.VideoFrame(width, height, "yuv420p")
            for channel, plane in enumerate(frame.planes):
                values = colors if i < frames // 2 else colors[::-1]
                row = bytearray(b"".join(bytes([c[channel]]) * (plane.width // 4)
                                         for c in values))
                x = i * (plane.width - 4) // frames
                row[x:x+4] = bytes([230 if not channel else 128]) * 4
                plane.update(bytes(row).ljust(plane.line_size, b"\x00") * plane.height)
            out.mux(stream.encode(frame))
        out.mux(stream.encode())
