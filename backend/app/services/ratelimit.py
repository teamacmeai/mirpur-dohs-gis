"""In-memory sliding-window rate limiter.

Note: This limiter is per-process. Run a single uvicorn worker so login attempt
limits are enforced consistently across requests.
"""

from collections import deque
from collections.abc import Callable
from threading import Lock
from time import monotonic

from fastapi import Request


class SlidingWindowRateLimiter:
    def __init__(
        self,
        max_attempts: int = 5,
        window_seconds: int = 15 * 60,
        clock: Callable[[], float] = monotonic,
    ) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._clock = clock
        self._lock = Lock()
        self._buckets: dict[str, deque[float]] = {}

    def _prune(self, bucket: deque[float], now: float) -> None:
        cutoff = now - self.window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def is_allowed(self, key: str) -> bool:
        now = self._clock()
        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None:
                return True
            self._prune(bucket, now)
            return len(bucket) < self.max_attempts

    def record_failure(self, key: str) -> None:
        now = self._clock()
        with self._lock:
            bucket = self._buckets.setdefault(key, deque())
            self._prune(bucket, now)
            bucket.append(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._buckets.pop(key, None)


def get_client_ip(request: Request, *, trust_proxy: bool) -> str:
    if trust_proxy:
        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            first_ip = forwarded_for.split(",")[0].strip()
            if first_ip:
                return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"
