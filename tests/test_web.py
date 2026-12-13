"""HTTP contract tests for the local UI."""
from importlib.util import find_spec
import unittest


@unittest.skipUnless(all(find_spec(m) for m in ("fastapi", "httpx", "python_multipart", "av")),
                     "install the optional web/test dependencies")
class WebTest(unittest.TestCase):
    def setUp(self):
        from fastapi.testclient import TestClient
        from filmharness.web import app
        self.client = TestClient(app, base_url="http://127.0.0.1")
        self.headers = {"X-FilmHarness": "local"}

    def test_demo_repair(self):
        data = self.client.get("/api/demo").json()
        self.assertEqual([r["verdict"] for r in data["results"]],
                         ["reject", "review", "reject"])
        payload = {"project": data["project"],
                   "repair": {"base": "C0", "asset": "take2", "offset": 24}}
        result = self.client.post("/api/review", json=payload, headers=self.headers).json()
        self.assertEqual(result["results"][-1]["seams"], [72])
        self.assertIn("C0-repair", result["report"])
        self.assertEqual(len(self.client.get("/api/demo").json()["results"]), 3)

    def test_validate(self):
        r = self.client.post("/api/review", json={"project": {}}, headers=self.headers)
        self.assertEqual(r.status_code, 422)
        self.assertEqual(self.client.post("/api/review", json={}).status_code, 403)
        self.assertEqual(self.client.get("/api/demo", headers={"Host": "not.local"}).status_code, 400)

    def test_invalid_media(self):
        result = self.client.post("/api/scan", headers=self.headers,
                                  files={"file": ("bad.mp4", b"not a video")})
        self.assertEqual(result.status_code, 422)

    def test_scan_and_annotate(self):
        from io import BytesIO
        import av
        data = BytesIO()
        with av.open(data, mode="w", format="matroska") as output:
            stream = output.add_stream("ffv1", rate=24)
            ctx = stream.cctx if hasattr(stream, "cctx") else stream.codec_context
            ctx.width, ctx.height, ctx.pix_fmt = 64, 36, "gray"
            for i in range(24):
                frame = av.VideoFrame(64, 36, "gray")
                plane = frame.planes[0]
                plane.update(bytes([0 if i < 12 else 255]) * plane.buffer_size)
                output.mux(stream.encode(frame))
            output.mux(stream.encode())
        response = self.client.post("/api/scan", headers=self.headers,
                                    files={"file": ("切点.mkv", data.getvalue())})
        self.assertEqual(response.status_code, 200, response.text)
        project = response.json()["project"]
        self.assertEqual(project["cues"][0]["frame"], 12)
        project["defects"].append({"asset": "source", "track": "video",
                                    "range": [12, 13], "issue": "闪屏",
                                    "observer": "manual", "status": "confirmed"})
        result = self.client.post("/api/review", json={"project": project},
                                  headers=self.headers).json()["results"][0]
        self.assertEqual(result["verdict"], "reject")
        self.assertEqual(result["defects"][0]["timeline"], [12, 13])
