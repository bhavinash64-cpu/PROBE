# Probe — Security & Privacy Requirements

Security is a launch requirement, not a post-beta feature.

## 1. Cloud Scanning Boundaries
- Allow `http://` and `https://` protocols only (reject `file://`, `ftp://`, `data:`, `javascript:`).
- Prevent SSRF and DNS rebinding at **connection time** via an egress-filtering proxy (not regex alone).
- Block loopback (`127.0.0.0/8`, `::1`), RFC1918 private ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`), and CGNAT (`100.64.0.0/10`).
- Isolate each worker inside Docker with strict CPU, RAM, and execution timeout caps.
- Respect anti-bot challenges (Cloudflare Turnstile, reCAPTCHA, hCaptcha) — detect early, abort cleanly, never bypass.

## 2. Safe Exploration Rules
- Default **Safe Mode** skips destructive verbs (`delete`, `remove`, `destroy`, `pay`, `buy`, `checkout`, `subscribe`, `logout`, `cancel`, `reset`).
- Block unsafe HTTP mutation methods (`DELETE`, `PUT`, `PATCH`) during public Safe Mode scans.
- Never perform exploit attempts, XSS payload injection, directory brute-forcing, or unauthorized authenticated testing on third-party sites.

## 3. Local CLI & Repository Privacy
- Never request repository access without explicit developer opt-in.
- Never upload an entire source repository by default.
- Exclude `.env*`, private keys, credentials, and `node_modules`.
- Redact secret-like tokens from logs and telemetry before upload.
- Provide `--local-only` mode that emits zero external telemetry.
- Require explicit developer approval before modifying any local source file.

## 4. Report Privacy & Storage
- Private reports use unpredictable IDs (e.g., UUID/nanoid).
- Configure artifact expiration (e.g., 30 days on R2) for screenshots and raw logs.
- Keep all LLM and infrastructure API keys strictly server-side.
