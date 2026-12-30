# API Guidelines

## Versioning

All public endpoints live under `/api/v1`. Breaking changes require a new version prefix, and the
old version is supported for six months.

## Errors

Errors use RFC 9457 problem details with a `type`, `title`, `status` and `trace_id`. Internal
exception messages are never returned to clients.

## Pagination

List endpoints use cursor pagination with `?cursor=` and `?limit=` (default 50, maximum 200).
Offset pagination is not allowed.

## Idempotency

`POST` endpoints that create resources accept an `Idempotency-Key` header. Keys are remembered for
24 hours and a repeated key returns the original response.

## Rate limits

Clients that exceed their quota receive 429 with a `Retry-After` header.
