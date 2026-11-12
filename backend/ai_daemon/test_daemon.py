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


if __name__ == "__main__":
    unittest.main()
