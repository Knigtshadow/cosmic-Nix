"""Integration tests for the Cosmic Nix AI daemon. Run: python -m unittest -v test_daemon"""
import json
import threading
import unittest

import numpy as np
import zmq

from client import AIDaemonClient, DaemonError
from cosmic_ai_daemon import AIDaemon, Config


class DaemonTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.daemon = AIDaemon(Config(endpoint="tcp://127.0.0.1:*", device="cpu", warmup=False, models_dir="__no_models__"))
        endpoint = cls.daemon.bind()
        cls.thread = threading.Thread(target=cls.daemon.serve_forever, daemon=True)
        cls.thread.start()
        cls.client = AIDaemonClient(endpoint, timeout_ms=20000)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.daemon.stop()
        cls.thread.join(timeout=5)

    @staticmethod
    def gradient(h=24, w=32, c=4):
        y, x = np.mgrid[0:h, 0:w]
        planes = [x * 255 // (w - 1), y * 255 // (h - 1), (x + y) * 255 // (w + h - 2)]
        if c == 4:
            planes.append(np.full((h, w), 255))
        return np.stack(planes, axis=2).astype(np.uint8)

    def test_ping_and_status(self):
        self.assertEqual(self.client.ping()["message"], "pong")
        status = self.client.status()
        self.assertEqual(status["device"], "cpu")
        self.assertIn("torch", status)

    def test_echoes_request_id(self):
        response, _ = self.client.request("ping", id="abc-123")
        self.assertEqual(response["id"], "abc-123")

    def test_super_resolution_rgba_shape_and_alpha(self):
        frame = self.gradient()
        frame[:, :, 3] = 200
        out = self.client.super_resolution(frame, scale=2)
        self.assertEqual(out.shape, (48, 64, 4))
        self.assertTrue(np.all(np.abs(out[:, :, 3].astype(int) - 200) <= 1))

    def test_super_resolution_rgb_scale_3(self):
        out = self.client.super_resolution(self.gradient(c=3), scale=3, sharpen=0.0)
        self.assertEqual(out.shape, (72, 96, 3))

    def test_super_resolution_preserves_flat_colour(self):
        frame = np.full((16, 16, 3), 90, dtype=np.uint8)
        out = self.client.super_resolution(frame, scale=2)
        self.assertTrue(np.all(np.abs(out.astype(int) - 90) <= 1))

    def test_denoise_reduces_noise_and_keeps_alpha(self):
        rng = np.random.default_rng(1)
        clean = np.full((48, 48, 4), 128, dtype=np.uint8)
        clean[:, :, 3] = 77
        noisy = clean.copy()
        noisy[:, :, :3] = np.clip(128 + rng.normal(0, 18, (48, 48, 3)), 0, 255).astype(np.uint8)
        out = self.client.denoise(noisy, strength=12)
        before = np.abs(noisy[:, :, :3].astype(int) - 128).mean()
        after = np.abs(out[:, :, :3].astype(int) - 128).mean()
        self.assertLess(after, before * 0.6)
        self.assertTrue(np.all(out[:, :, 3] == 77))

    def test_errors_are_reported_not_fatal(self):
        with self.assertRaisesRegex(DaemonError, "unknown task"):
            self.client.request("telepathy")
        with self.assertRaisesRegex(DaemonError, "payload"):
            self.client.request("super_resolution", width=4, height=4, channels=3)
        with self.assertRaisesRegex(DaemonError, "scale"):
            self.client.request("super_resolution", self.gradient(), scale=9)
        self.assertEqual(self.client.ping()["message"], "pong")  # still alive

    def test_payload_size_mismatch_and_bad_json(self):
        sock = zmq.Context.instance().socket(zmq.REQ)
        sock.setsockopt(zmq.RCVTIMEO, 10000)
        sock.setsockopt(zmq.LINGER, 0)
        sock.connect(self.daemon.endpoint)
        try:
            sock.send_multipart([json.dumps({"task": "denoise", "width": 8, "height": 8, "channels": 3}).encode(), b"\x00" * 10])
            reply = json.loads(sock.recv_multipart()[0])
            self.assertEqual(reply["status"], "error")
            self.assertIn("payload is 10 bytes", reply["message"])

            sock.send(b"{not json")
            reply = json.loads(sock.recv())
            self.assertEqual(reply["status"], "error")
            self.assertIn("not valid JSON", reply["message"])
        finally:
            sock.close(linger=0)

    def test_tiled_model_inference_matches_untiled_result(self):
        import tempfile
        from pathlib import Path

        import torch

        with tempfile.TemporaryDirectory() as tmp:
            torch.jit.script(torch.nn.Upsample(scale_factor=2, mode="nearest")).save(str(Path(tmp) / "sr_x2.pt"))
            daemon = AIDaemon(Config(endpoint="tcp://127.0.0.1:*", device="cpu", warmup=False, models_dir=tmp))
            endpoint = daemon.bind()
            t = threading.Thread(target=daemon.serve_forever, daemon=True)
            t.start()
            client = AIDaemonClient(endpoint, timeout_ms=20000)
            try:
                frame = self.gradient(50, 70, 3)
                response, out = client.request("super_resolution", frame, scale=2, sharpen=0.0, tile=32)
                self.assertEqual(response["method"], "model:sr_x2")
                expected = frame.repeat(2, axis=0).repeat(2, axis=1)
                self.assertEqual(out.shape, expected.shape)
                self.assertTrue(np.array_equal(out, expected))
            finally:
                client.close()
                daemon.stop()
                t.join(timeout=5)

    def test_oversized_frame_rejected(self):
        small = AIDaemon(Config(endpoint="tcp://127.0.0.1:*", device="cpu", warmup=False, max_frame_bytes=1000, models_dir="__no_models__"))
        endpoint = small.bind()
        t = threading.Thread(target=small.serve_forever, daemon=True)
        t.start()
        client = AIDaemonClient(endpoint, timeout_ms=10000)
        try:
            with self.assertRaisesRegex(DaemonError, "exceeds"):
                client.super_resolution(self.gradient(40, 40, 4))
        finally:
            client.close()
            small.stop()
            t.join(timeout=5)

    def test_roto_mask_and_depth_map(self):
        frame = np.zeros((48, 64, 4), dtype=np.uint8)
        frame[12:36, 16:48, :3] = [240, 120, 40]
        frame[:, :, 3] = 255

        roto_resp, roto_img = self.client.request("roto_mask", frame, softness=2.0)
        self.assertEqual(roto_resp["status"], "success")
        self.assertEqual(roto_img.shape, (48, 64, 4))
        self.assertIn("foreground_ratio", roto_resp)

        depth_resp, depth_img = self.client.request("depth_map", frame)
        self.assertEqual(depth_resp["status"], "success")
        self.assertEqual(depth_img.shape, (48, 64, 4))
        self.assertTrue(np.array_equal(depth_img[:, :, 0], depth_img[:, :, 1]))

    def test_shot_detect_and_optical_flow(self):
        f1 = np.zeros((32, 48, 4), dtype=np.uint8)
        f1[:, :24, :3] = [20, 40, 220]
        f1[:, :, 3] = 255
        f2 = np.zeros((32, 48, 4), dtype=np.uint8)
        f2[:, 16:40, :3] = [220, 40, 20]
        f2[:, :, 3] = 255

        cut_resp, cut_img = self.client.request("shot_detect", f1, frame2=f2, threshold=0.25)
        self.assertEqual(cut_resp["status"], "success")
        self.assertIsNone(cut_img)
        self.assertTrue(cut_resp["is_cut"])

        flow_resp, flow_img = self.client.request("optical_flow", f1, frame2=f2)
        self.assertEqual(flow_resp["status"], "success")
        self.assertEqual(flow_img.shape, (32, 48, 4))
        self.assertIn("mean_magnitude", flow_resp)

    def test_transcribe_and_audio_separate_wav(self):
        import tempfile
        import wave
        from pathlib import Path

        sr = 16000
        t = np.linspace(0.0, 1.0, sr, endpoint=False)
        tone = np.zeros_like(t)
        tone[sr // 4 : (3 * sr) // 4] = 0.6 * np.sin(2.0 * np.pi * 440.0 * t[sr // 4 : (3 * sr) // 4])
        pcm = np.clip(np.round(tone * 32767.0), -32768, 32767).astype(np.int16)

        with tempfile.TemporaryDirectory() as tmp:
            wav_path = Path(tmp) / "sample.wav"
            with wave.open(str(wav_path), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm.tobytes())

            tr_resp, _ = self.client.request("transcribe", media_path=str(wav_path))
            self.assertEqual(tr_resp["status"], "success")
            self.assertGreaterEqual(len(tr_resp["segments"]), 1)

            sep_resp, _ = self.client.request("audio_separate", media_path=str(wav_path), output_dir=tmp)
            self.assertEqual(sep_resp["status"], "success")
            self.assertTrue(Path(sep_resp["vocals_path"]).is_file())
            self.assertTrue(Path(sep_resp["accompaniment_path"]).is_file())

    def test_named_model_caching_and_path_confinement(self):
        import tempfile
        from pathlib import Path
        import torch

        with tempfile.TemporaryDirectory() as tmp:
            class HalfConst(torch.nn.Module):
                def forward(self, x):
                    return torch.full((1, 1, x.shape[2], x.shape[3]), 0.5, dtype=x.dtype, device=x.device)

            torch.jit.script(HalfConst()).save(str(Path(tmp) / "roto_seg.pt"))
            daemon = AIDaemon(Config(endpoint="tcp://127.0.0.1:*", device="cpu", warmup=False, models_dir=tmp))
            endpoint = daemon.bind()
            t = threading.Thread(target=daemon.serve_forever, daemon=True)
            t.start()
            client = AIDaemonClient(endpoint, timeout_ms=20000)
            try:
                frame = self.gradient(24, 32, 4)
                resp, out = client.request("roto_mask", frame, softness=0.0)
                self.assertEqual(resp["method"], "model:roto_seg")
                self.assertEqual(out.shape, (24, 32, 4))
                self.assertIn("roto_seg", client.status()["models_loaded"])
                with self.assertRaisesRegex(DaemonError, "models directory"):
                    client.request("roto_mask", frame, model=str(Path(tmp).parent / "escape.pt"))
            finally:
                client.close()
                daemon.stop()
                t.join(timeout=5)

    def test_client_convenience_helpers(self):
        f1 = self.gradient(24, 32, 4)
        f2 = np.roll(f1, 4, axis=1)
        roto = self.client.roto_mask(f1, softness=1.0)
        self.assertEqual(roto.shape, (24, 32, 4))
        depth = self.client.depth_map(f1)
        self.assertEqual(depth.shape, (24, 32, 4))
        shot = self.client.shot_detect(f1, f2, threshold=0.5)
        self.assertIn("score", shot)
        flow_meta, flow_img = self.client.optical_flow(f1, f2)
        self.assertIn("mean_magnitude", flow_meta)
        self.assertEqual(flow_img.shape, (24, 32, 4))
        inv = self.client.list_models()
        self.assertEqual(inv["status"], "success")
        self.assertGreaterEqual(len(inv["models"]), 5)


if __name__ == "__main__":
    unittest.main()
