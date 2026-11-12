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

    def request(self, task: str, frame: Optional[np.ndarray] = None, **params: Any) -> Tuple[Dict[str, Any], Optional[np.ndarray]]:
        """Sends one request; returns (response header, frame or None). Raises DaemonError on failure."""
        header: Dict[str, Any] = {"task": task, **params}
        parts = []
        if frame is not None:
            if frame.dtype != np.uint8 or frame.ndim != 3 or frame.shape[2] not in (3, 4):
                raise ValueError("frame must be a uint8 array shaped (height, width, 3|4)")
            frame = np.ascontiguousarray(frame)
            header.update(height=frame.shape[0], width=frame.shape[1], channels=frame.shape[2])
            parts.append(frame)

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

    def super_resolution(self, frame: np.ndarray, scale: int = 2, **params: Any) -> np.ndarray:
        out = self.request("super_resolution", frame, scale=scale, **params)[1]
        assert out is not None
        return out

    def denoise(self, frame: np.ndarray, strength: float = 5.0) -> np.ndarray:
        out = self.request("denoise", frame, strength=strength)[1]
        assert out is not None
        return out
