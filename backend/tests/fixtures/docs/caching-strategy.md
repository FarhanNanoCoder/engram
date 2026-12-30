# Caching Strategy

Meridian uses Redis as a shared cache.

## Cache-aside

Services read from Redis first and fall back to PostgreSQL, writing the result back with a TTL.
Writes update the database and then delete the cache key; the cache is never updated in place.

## TTLs

| Data             | TTL        |
| ---------------- | ---------- |
| User profile     | 5 minutes  |
| Feature flags    | 30 seconds |
| Account settings | 1 hour     |

TTLs get 10 percent random jitter so that keys do not expire together.

## Stampede protection

On a miss for a hot key a service takes a short Redis lock (`SET NX PX`) before recomputing. Other
callers wait and reread the cache.

## Eviction

The cluster uses the `allkeys-lru` eviction policy. Nothing may be stored only in Redis.
