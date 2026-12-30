# Token Validation

Every backend service validates access tokens itself in the `require_auth` middleware.

## Verification steps

1. Read the `Authorization: Bearer <token>` header.
2. Look up the public key by the `kid` header in the JWKS document served at
   `GET /auth/.well-known/jwks.json`.
3. Verify the RS256 signature. Tokens declaring `alg: none` or HS256 are rejected.
4. Check `exp`, `nbf`, `iss` and `aud`, allowing 30 seconds of clock skew.
5. Attach `sub` and `roles` to the request context.

## Key rotation

Signing keys rotate every 90 days. The previous public key stays in the JWKS document for 24 hours
so that tokens issued just before rotation remain valid. Services cache the JWKS for 10 minutes and
refetch immediately when they see an unknown `kid`.

## Failure responses

Missing or invalid tokens return 401. A valid token without the required role returns 403.
