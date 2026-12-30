# Authentication Service

The Meridian platform authenticates every request through the `auth-service`. It verifies user
credentials, issues tokens and manages their lifetime.

## Login flow

1. The client sends email and password to `POST /auth/login`.
2. `AuthService` loads the user through `UserRepository.find_by_email`.
3. The password is checked against an Argon2id hash. Plaintext passwords are never stored.
4. After five failed attempts within fifteen minutes the account is locked for thirty minutes.
5. On success the service returns an access token and a refresh token.

## Tokens

Access tokens are JWTs signed with RS256 and expire after 15 minutes. Refresh tokens are opaque
random strings that expire after 30 days and are stored hashed in PostgreSQL.

## Refresh and logout

`POST /auth/refresh` rotates the refresh token: the old one is revoked and a new pair is issued.
Reuse of a revoked refresh token revokes the whole token family. `POST /auth/logout` revokes the
current family.

## Key decisions

- RS256 instead of HS256, so downstream services verify tokens without holding a signing secret.
- Short access token lifetime instead of a server-side revocation list.
