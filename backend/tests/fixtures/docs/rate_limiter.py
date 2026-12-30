"""Token bucket rate limiter used by the Meridian API gateway."""

import time

import redis.asyncio as redis

DEFAULT_CAPACITY = 100
DEFAULT_REFILL_PER_SECOND = 10

BUCKET_SCRIPT = """
local tokens = tonumber(redis.call('HGET', KEYS[1], 'tokens') or ARGV[1])
local updated = tonumber(redis.call('HGET', KEYS[1], 'updated') or ARGV[3])
tokens = math.min(tonumber(ARGV[1]), tokens + (ARGV[3] - updated) * ARGV[2])
local allowed = tokens >= 1
if allowed then tokens = tokens - 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'updated', ARGV[3])
redis.call('EXPIRE', KEYS[1], 3600)
return allowed and 1 or 0
"""


class TokenBucketRateLimiter:
    def __init__(
        self,
        client: redis.Redis,
        capacity: int = DEFAULT_CAPACITY,
        refill_per_second: float = DEFAULT_REFILL_PER_SECOND,
    ) -> None:
        self._client = client
        self._capacity = capacity
        self._refill = refill_per_second

    async def allow(self, api_key: str) -> bool:
        """Consume one token for the key; the Lua script keeps the update atomic."""
        try:
            result = await self._client.eval(
                BUCKET_SCRIPT, 1, f"ratelimit:{api_key}", self._capacity, self._refill, time.time()
            )
        except redis.RedisError:
            # fail open: a Redis outage must not take the API down
            return True
        return bool(result)

    def retry_after_seconds(self) -> int:
        return max(1, round(1 / self._refill))
