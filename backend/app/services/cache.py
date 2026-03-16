import json
import time
from typing import Any

from redis import Redis

from app.core.config import get_settings

settings = get_settings()


class LocalCacheClient:
    def __init__(self) -> None:
        self.data: dict[str, str] = {}
        self.expiry: dict[str, float] = {}

    def _is_expired(self, key: str) -> bool:
        exp = self.expiry.get(key)
        return exp is not None and exp <= time.time()

    def _cleanup(self, key: str) -> None:
        if self._is_expired(key):
            self.data.pop(key, None)
            self.expiry.pop(key, None)

    def get(self, key: str) -> str | None:
        self._cleanup(key)
        return self.data.get(key)

    def set(self, key: str, value: str, ex: int | None = None) -> None:
        self.data[key] = value
        if ex is not None:
            self.expiry[key] = time.time() + ex

    def incr(self, key: str) -> int:
        self._cleanup(key)
        current = int(self.data.get(key, "0")) + 1
        self.data[key] = str(current)
        return current

    def expire(self, key: str, seconds: int) -> None:
        self.expiry[key] = time.time() + seconds


class Cache:
    def __init__(self) -> None:
        try:
            self.client = Redis.from_url(settings.redis_url, decode_responses=True)
            self.client.ping()
        except Exception:
            self.client = LocalCacheClient()

    def get_json(self, key: str) -> dict[str, Any] | None:
        value = self.client.get(key)
        return json.loads(value) if value else None

    def set_json(self, key: str, data: dict[str, Any], ex: int = 300) -> None:
        self.client.set(key, json.dumps(data), ex=ex)


cache = Cache()
