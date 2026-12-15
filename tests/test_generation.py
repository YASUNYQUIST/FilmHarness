import importlib.util
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


@unittest.skipUnless(all(importlib.util.find_spec(m) for m in
                         ("fastapi", "av", "httpx", "python_multipart")), "web dependencies")
class GenerationTests(unittest.TestCase):
    def setUp(self):
        import httpx
        from fastapi.testclient import TestClient
        from filmharness import web
        from filmharness.generation import Jobs
        from filmharness.providers import Wan
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.requests = []
        self.status = "SUCCEEDED"
        self.url = "https://dashscope-result-sh.oss-accelerate.aliyuncs.com/v.mp4?signature=private"

        def mock(req):
            self.requests.append(req)
            if req.method == "POST":
                if self.status == "timeout":
                    raise httpx.ReadTimeout("private")
                return httpx.Response(200, json={"output": {"task_id": "test123"}})
            if req.url.host.startswith("dashscope-result"):
                return httpx.Response(200, content=self.video)
            return httpx.Response(200, json={"output": {"task_id": "test123",
                                  "task_status": self.status, "video_url": self.url}})
        self.provider = Wan("ws-test", "fake-secret", httpx.MockTransport(mock))
        self.jobs = Jobs(self.root, self.provider)
        self.enterContext(patch.object(web, "jobs", self.jobs))
        self.enterContext(patch.dict(os.environ, FILMHARNESS_WAN_LIMIT_FEN="360",
                                     DASHSCOPE_WORKSPACE_ID="ws-test"))
        self.client = TestClient(web.app, base_url="http://127.0.0.1",
                                 headers={"x-filmharness": "local"})
        self.payload = {"source": "demo C1", "prompt": "测试", "duration": 6,
                        "provider": "wan", "required": {"signal": "video"}}
        self.consent = {"approved": True, "provider": "wan", "estimate_fen": 360,
                        "confirm_paid": True}

    def draft(self, **changes):
        response = self.client.post("/api/jobs", json=self.payload | changes)
        self.assertEqual(response.status_code, 200, response.text)
        return "/api/jobs/" + response.json()["id"]

    def post(self, path, **kwargs):
        return self.client.post(path + "/approve", json=self.consent | kwargs)

    def local(self):
        path = self.draft(provider="local", duration=2)
        response = self.post(path, provider="local", estimate_fen=0, confirm_paid=False)
        self.assertEqual(response.json()["state"], "ready", response.text)
        return path

    def test_offline_round_trip(self):
        path = self.local()
        data = self.client.post(path + "/inspect").json()
        self.assertEqual(data["project"]["duration"], 48)
        self.assertFalse(data["project"]["complete"])
        self.assertEqual(data["project"]["evidence"], [])
        self.assertIn("标注不足 signal", data["results"][0]["pending"])
        self.assertEqual(self.client.get(path + "/video", headers={"Range": "bytes=0-31"}).status_code, 206)
        self.assertFalse(self.requests)

    def test_budget_and_approval(self):
        path = self.draft()
        for params in ({"confirmed": True}, {"approved": False}, {"confirm_paid": False},
                       {"estimate_fen": 0}, {"provider": "local"}, {"prompt": "替换"}):
            self.assertEqual(self.post(path, **params).status_code, 422)
        with patch.dict(os.environ, FILMHARNESS_WAN_LIMIT_FEN="0"):
            self.assertEqual(self.post(path).status_code, 422)
        self.assertFalse(self.requests)
        self.assertEqual(self.post(path).json()["state"], "pending")
        self.assertEqual(self.post(path).status_code, 422)
        self.assertEqual(self.post(self.draft()).status_code, 422)
        self.assertEqual(len(self.requests), 1)

    def test_cloud_transport_mock(self):
        import json
        from filmharness.generation import Jobs
        from filmharness import web
        self.video = self.client.get(self.local() + "/video").content
        path = self.draft()
        self.post(path)
        req = self.requests[0]
        self.assertEqual(req.headers["X-DashScope-Async"], "enable")
        self.assertEqual(req.url.host, "ws-test.cn-beijing.maas.aliyuncs.com")
        self.assertEqual(json.loads(req.content)["input"], {"prompt": "测试"})
        self.assertEqual(json.loads(req.content)["parameters"]["duration"], 6)
        with patch.object(web, "jobs", Jobs(self.root, self.provider)):
            self.status = "RUNNING"
            self.assertEqual(self.client.post(path + "/refresh").json()["state"], "running")
            self.status = "SUCCEEDED"
            self.assertEqual(self.client.post(path + "/refresh").json()["state"], "ready")
        self.assertEqual(self.requests[1].url.path, "/api/v1/tasks/test123")
        self.assertNotIn("authorization", self.requests[-1].headers)
        saved = self.client.get("/api/jobs").text
        self.assertNotIn("private", saved)
        self.assertNotIn("fake-secret", saved)

    def test_unknown_never_resubmitted(self):
        self.status = "timeout"
        path = self.draft()
        self.assertEqual(self.post(path).json()["state"], "unknown")
        self.assertEqual(self.client.post(path + "/refresh").status_code, 422)
        self.assertEqual(self.post(path).status_code, 422)
        self.assertEqual(self.client.get("/api/jobs").json()["reserved"], 360)
        self.assertEqual(len(self.requests), 1)

    def test_block_untrusted_media(self):
        self.url = "https://example.com/video.mp4"
        path = self.draft()
        self.post(path)
        self.assertEqual(self.client.post(path + "/refresh").json()["state"], "fetch_error")
        self.assertEqual(len(self.requests), 2)
        self.status = "FAILED"
        self.assertEqual(self.client.post(path + "/refresh").json()["state"], "failed")
        self.assertEqual(self.client.post(path + "/refresh").status_code, 422)
