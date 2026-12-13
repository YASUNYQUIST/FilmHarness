import importlib.util
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from filmharness.media import scan, subtitle_candidates
from filmharness.review import validate, evaluate


class MediaTest(unittest.TestCase):
    def test_srt(self):
        with TemporaryDirectory() as tmp:
            srt = Path(tmp) / "test.srt"
            srt.write_text("1\n00:00:01,500 --> 00:00:02,500\n候鸟归巢\n", encoding="utf8")
            p = {"media":{"source":{"has_audio":True}}, "fps":24,
                 "required":{}, "evidence":[]}
            subtitle_candidates(p, srt, "归巢")
            self.assertEqual(p["evidence"][0]["range"], [36,60])
            self.assertEqual(p["evidence"][0]["status"], "candidate")

    @unittest.skipUnless(importlib.util.find_spec("av"), "optional media dependency")
    def test_decode_hard_cut(self):
        import av
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "黑白切换.mkv"
            with av.open(path, "w") as out:
                stream = out.add_stream("ffv1", rate=24)
                ctx = stream.cctx if hasattr(stream, "cctx") else stream.codec_context
                ctx.width, ctx.height = 64, 36
                ctx.pix_fmt = "gray"
                audio = out.add_stream("pcm_s16le", rate=48000)
                audio_ctx = audio.cctx if hasattr(audio, "cctx") else audio.codec_context
                audio_ctx.layout = "mono"
                for k in range(24):
                    frame = av.VideoFrame(64, 36, "gray")
                    plane = frame.planes[0]
                    plane.update(bytes([0 if k < 12 else 255]) * plane.buffer_size)
                    out.mux(stream.encode(frame))
                    sound = av.AudioFrame(format="s16", layout="mono", samples=2000)
                    sound.sample_rate = 48000
                    sound.pts = k * 2000
                    sound.planes[0].update(bytes(sound.planes[0].buffer_size))
                    out.mux(audio.encode(sound))
                out.mux(stream.encode())
                out.mux(audio.encode())
            p = scan(path)
            validate(p)
            self.assertEqual(p["duration"], 24)
            self.assertEqual([cue["frame"] for cue in p["cues"]], [12])
            self.assertTrue(evaluate(p, p["cuts"][0])["pending"])
            self.assertEqual(p["tracks"]["source"], ["video", "audio"])
            srt = path.with_suffix(".srt")
            srt.write_text("1\n00:00:00,200 --> 00:00:00,600\n暗号\n", encoding="utf8")
            subtitle_candidates(p, srt, "暗号")
            validate(p)
            result = evaluate(p, p["cuts"][0])
            self.assertEqual(result["events"][0]["timeline"], [4, 15])
            self.assertIn("code", result["pending"][0])
