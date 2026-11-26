"""Client for the Cosmic Nix AI daemon (see cosmic_ai_daemon.py for the protocol)."""
from __future__ import annotations

import json
import threading
from typing import Any, Dict, Optional, Tuple

import numpy as np
import zmq


class DaemonError(RuntimeError):
    """The daemon rejected or failed a request."""


class AIDaemonClient:
    """Thread-safe REQ client with timeouts and automatic reconnect.

    A REQ socket that times out is stuck waiting for its reply, so on timeout
    the socket is discarded and rebuilt ("lazy pirate" pattern).
    """

    def __init__(self, endpoint: str = "tcp://127.0.0.1:5555", timeout_ms: int = 30000) -> None:
        self.endpoint = endpoint
        self.timeout_ms = timeout_ms
        self._context = zmq.Context.instance()
        self._socket: Optional[zmq.Socket] = None
        self._lock = threading.Lock()

    def _connect(self) -> zmq.Socket:
        sock = self._context.socket(zmq.REQ)
        sock.setsockopt(zmq.LINGER, 0)
        sock.setsockopt(zmq.RCVTIMEO, self.timeout_ms)
        sock.setsockopt(zmq.SNDTIMEO, self.timeout_ms)
        sock.connect(self.endpoint)
        return sock

    def close(self) -> None:
        with self._lock:
            if self._socket is not None:
                self._socket.close(linger=0)
                self._socket = None

    def request(
        self,
        task: str,
        frame: Optional[np.ndarray] = None,
        frame2: Optional[np.ndarray] = None,
        **params: Any,
    ) -> Tuple[Dict[str, Any], Optional[np.ndarray]]:
        """Sends one request; returns (response header, frame or None). Raises DaemonError on failure."""
        header: Dict[str, Any] = {"task": task, **params}
        parts = []
        for idx, frm in enumerate((frame, frame2)):
            if frm is None:
                continue
            if frm.dtype != np.uint8 or frm.ndim != 3 or frm.shape[2] not in (3, 4):
                raise ValueError("frame must be a uint8 array shaped (height, width, 3|4)")
            arr = np.ascontiguousarray(frm)
            if idx == 0:
                header.update(height=arr.shape[0], width=arr.shape[1], channels=arr.shape[2])
            parts.append(arr)

        with self._lock:
            if self._socket is None:
                self._socket = self._connect()
            try:
                self._socket.send_multipart([json.dumps(header).encode("utf-8"), *parts], copy=False)
                reply = self._socket.recv_multipart()
            except zmq.Again as exc:
                self._socket.close(linger=0)
                self._socket = None
                raise DaemonError(f"daemon did not answer '{task}' within {self.timeout_ms} ms") from exc

        response = json.loads(reply[0])
        if response.get("status") != "success":
            raise DaemonError(response.get("message", "unknown daemon error"))
        if len(reply) == 2:
            h, w, c = response["height"], response["width"], response["channels"]
            return response, np.frombuffer(reply[1], dtype=np.uint8).reshape(h, w, c)
        return response, None

    def ping(self) -> Dict[str, Any]:
        return self.request("ping")[0]

    def status(self) -> Dict[str, Any]:
        return self.request("status")[0]

    def list_models(self) -> Dict[str, Any]:
        return self.request("list_models")[0]

    def super_resolution(self, frame: np.ndarray, scale: int = 2, **params: Any) -> np.ndarray:
        out = self.request("super_resolution", frame, scale=scale, **params)[1]
        assert out is not None
        return out

    def denoise(self, frame: np.ndarray, strength: float = 5.0) -> np.ndarray:
        out = self.request("denoise", frame, strength=strength)[1]
        assert out is not None
        return out

    def roto_mask(self, frame: np.ndarray, softness: float = 3.0, **params: Any) -> np.ndarray:
        out = self.request("roto_mask", frame, softness=softness, **params)[1]
        assert out is not None
        return out

    def depth_map(self, frame: np.ndarray, **params: Any) -> np.ndarray:
        out = self.request("depth_map", frame, **params)[1]
        assert out is not None
        return out

    def shot_detect(
        self,
        frame1: Optional[np.ndarray] = None,
        frame2: Optional[np.ndarray] = None,
        *,
        media_path: Optional[str] = None,
        threshold: float = 0.35,
        **params: Any,
    ) -> Dict[str, Any]:
        if media_path is not None:
            return self.request("shot_detect", media_path=media_path, threshold=threshold, **params)[0]
        return self.request("shot_detect", frame1, frame2=frame2, threshold=threshold, **params)[0]

    def optical_flow(self, frame1: np.ndarray, frame2: np.ndarray) -> Tuple[Dict[str, Any], np.ndarray]:
        resp, out = self.request("optical_flow", frame1, frame2=frame2)
        assert out is not None
        return resp, out

    def transcribe(self, media_path: str, language: str = "en") -> Dict[str, Any]:
        return self.request("transcribe", media_path=media_path, language=language)[0]

    def audio_separate(self, media_path: str, output_dir: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {"media_path": media_path}
        if output_dir is not None:
            params["output_dir"] = output_dir
        return self.request("audio_separate", **params)[0]
