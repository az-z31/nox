import time

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from app.services.cache import cache


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, requests_per_minute: int = 120):
        super().__init__(app)
        self.requests_per_minute = requests_per_minute

    async def dispatch(self, request: Request, call_next):
        ip = request.client.host if request.client else "unknown"
        minute_bucket = int(time.time() // 60)
        key = f"rl:{ip}:{minute_bucket}"

        count = cache.client.incr(key)
        if count == 1:
            cache.client.expire(key, 70)

        if count > self.requests_per_minute:
            return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})

        return await call_next(request)
