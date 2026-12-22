# ADR 0004 — PBKDF2-HMAC-SHA256 via Web Crypto for local passwords

- Status: accepted
- Date: 2026-12-02

## Context

Profile accounts need secure password storage on web, Electron, and Android WebView.
Native Node hashing is unavailable in the browser; Argon2/scrypt WASM adds weight and
native build risk.

## Decision

- Use Web Crypto `PBKDF2` with SHA-256, a random 16-byte salt, and 600,000 iterations.
- Store `pbkdf2_sha256$600000$<salt-b64>$<hash-b64>`; never store or log plaintext.
- Compare derived bytes in constant time.
- Keep hashing behind the auth service so server-issued credentials can replace it.

## Consequences

- Hashing takes a few hundred milliseconds on low-end devices; acceptable at login and
  registration.
- Web Crypto is available in all target runtimes (secure context required for PWA).
- A future server will use its own hashing policy; local hashes are not uploaded.
