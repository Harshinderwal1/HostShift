# ShiftTag security audit and implementation record

**Assessment date:** 28 November 2026  
**Scope:** Current repository source, configuration, and documentation. Read-only source review; no application runtime or deployment was inspected.  
**Context:** The README describes a local, single-process pilot using SQLite. It has `admin` and `hotel_manager` accounts; worker records are manually reviewed and workers do not sign in. Payment and WhatsApp flows are simulators. No live provider or webhook is configured.

## Executive assessment

The current code is a useful local pilot and has meaningful baseline controls: SQL values are parameterized, manager records are scoped by `hotel_id` in the API, sessions use random opaque tokens whose hashes are stored, new password hashes use Argon2id, and simulator endpoints require server-side roles. Existing scrypt hashes remain verifiable and upgrade to Argon2id after successful login. The code does not support the requested production architecture yet. In particular, it has no MFA, phone OTP, worker identity, fine-grained admin roles, PostgreSQL/RLS, encrypted database fields, real provider webhooks, shared rate-limit storage, or production reset delivery.

The initial review found the following weaknesses. The first implementation phase below remediates the current code paths for bounded API bodies, login throttling, and sandbox reset-link exposure by default. These changes do not make this pilot production-ready.

## Baseline findings and risk ranking

### Medium — Unbounded JSON request bodies (remediated)

Before the change, `bodyOf()` called `request.json()` without a size limit for every API mutation. Unauthenticated routes include worker registration and hotel access requests. A remote caller able to reach the server could send a very large body and force it to be buffered and parsed, consuming memory and CPU in the single Node.js process. The limit is now enforced while reading the stream, with a 64 KiB cap, strict JSON object parsing, and 413/400/415 responses in `src/lib/security.ts`.

### Medium — Login throttling trusted caller-controlled forwarding headers (remediated for account guessing)

Before the change, the login counter key included the first value in `X-Forwarded-For`. A caller could vary that header when the server or reverse proxy did not sanitize it, obtaining a fresh eight-attempt window for the same account. The counter is now keyed by a SHA-256 digest of the normalized account identifier, is bounded in memory, and records a rate-limit audit event without storing the email. This is still per-process state: an application restart or multiple instances do not share counters. Production ingress must also enforce network-based limits using trusted client-IP metadata.

### Medium — Sandbox forgot-password endpoint disclosed bearer reset links (restricted by default)

Before the change, any unauthenticated caller could submit an email to `auth/forgot`; when the account existed and sandbox mode was active, the response included a valid password-reset URL. That disclosed account existence and let the caller reset the account. Sandbox mode is limited to non-production, but an exposed development or shared staging server could still be affected. Link display is now separately opt-in with `SHIFTTAG_SANDBOX_RESET_LINKS=false` by default. Keep it disabled outside a private local demo. Resetting a password now invalidates all outstanding reset tokens and sessions atomically.

### Medium — Build trace included the local database and repository files (remediated)

`next build` initially reported that resolving the configurable SQLite path caused the entire project to be traced. Inspection of the generated API route trace confirmed it included `data/hostshift.sqlite` and its WAL files, as well as repository documents and tests. A deployment platform consuming Next.js output traces could therefore package local database records and internal project files. Whether the artifact is exposed depends on the deployment pipeline; the sensitivity of the local database contents was not inspected. Next.js now excludes local data, environment files, tests, and internal docs from server traces, and the dynamic path is explicitly ignored by Turbopack tracing. The integration suite checks that the API route trace does not contain the database or security docs.

## Existing controls observed

- API handlers use server-side role checks. Hotel manager shift and assignment reads/actions use hotel ownership predicates; missing cross-hotel records generally return 404.
- SQLite queries use prepared statements. The one dynamic column update is assembled from a fixed allowlist.
- Session tokens and reset tokens are random and stored as SHA-256 hashes; new passwords are salted and hashed with Argon2id. Existing scrypt hashes are migrated after successful authentication.
- Password reset expires after 30 minutes, and password changes revoke sessions. The updated flow marks all reset tokens for the account used in one transaction.
- Worker registration stores approximate coordinates rounded to three decimal places and says not to enter a home address. It records WhatsApp alert consent and does not collect bank details.
- Payment and WhatsApp provider adapters fail closed if configured for a non-sandbox mode. Sandbox success is clearly simulated and moves no money.
- React renders data through normal JSX. The reviewed UI has no `dangerouslySetInnerHTML` sink. No upload endpoint, webhook, outbound URL fetch, or arbitrary file path API was found.

## Architecture and trust boundaries

```mermaid
flowchart LR
  Browser[Browser UI] -->|same-origin JSON, session cookie| API[Next.js 16 Node API]
  Public[Unauthenticated callers] -->|login, reset, hotel request, worker registration| API
  API -->|role and hotel ownership checks| Auth[Auth and authorization]
  Auth --> DB[(Local SQLite file)]
  API --> DB
  API --> Sim[WhatsApp and payment simulators]
  Sim --> DB
  Admin[Admin account] -->|cross-hotel pilot operations| API
  Manager[Hotel manager] -->|own hotel resources| API
```

The current database boundary is a local SQLite file with WAL mode and foreign keys. File permissions, host encryption, backups, reverse-proxy behavior, TLS, and deployment isolation are outside this repository and were not verified. There is no PostgreSQL or Prisma configuration, so PostgreSQL/RLS controls cannot be claimed.

## Phase 1 implemented

- API request bodies are streamed and capped at 64 KiB; malformed JSON, arrays, non-JSON content, and oversized bodies are rejected.
- Browser mutations require a same-origin `Origin` matching the request URL. Forwarded host headers are not part of this comparison.
- Login throttling is account-based and bounded; worker registration attempts are keyed by a digest of the phone number rather than an untrusted forwarding header. Both maps remain process-local.
- API responses have `Cache-Control: no-store` and an `X-Request-ID`. Error responses are generic and server logs contain the request ID and error class rather than raw exception details.
- Next.js Proxy sets a per-request nonce CSP. The policy allows inline styles because the UI uses style attributes, but does not allow inline scripts. Security headers include `nosniff`, `no-referrer`, `DENY` framing, a limited Permissions Policy, and production-only HSTS.
- Production sessions use a `__Host-` cookie with `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`, and a 12-hour maximum age. Local development retains a non-prefixed cookie so HTTP localhost works.
- Reset tokens are single-use, expire after 30 minutes, invalidate sibling reset tokens on success, and are applied in a transaction that also revokes sessions. Sandbox reset URLs are disabled by default and require the explicit local-only environment option.
- Added automated tests for body bounds, JSON shape/content type, same-origin checks, and bounded rate-limit behavior.
- Next.js server traces exclude the local database, environment files, internal docs, tests, and generated TypeScript build metadata.

## Phased implementation plan and remaining work

### Phase 1 — Pilot web/API baseline (implemented)

Body limits, origin enforcement, request IDs, safe errors, security headers, shorter host-scoped production sessions, safer reset-token handling, account-based login throttling, and focused unit tests.

### Phase 2 — Identity and authorization for a real launch (partially implemented)

New password hashes use Node.js's built-in Argon2id API; existing scrypt hashes are upgraded after successful login. This API is a release-candidate feature in the tested Node 24 runtime, so pin and validate the runtime before deployment. Add MFA for privileged accounts, verified phone OTP for workers, password policy and reset delivery, explicit roles for Super Admin/Operations Admin/Hotel Owner/Hotel Manager/Worker, session administration, and authorization tests for every operation. The present app only has `admin` and `hotel_manager`; the additional roles are not simulated.

### Phase 3 — Tenant and data protection (not implemented)

Choose a managed PostgreSQL deployment and migration path, add database-side tenant isolation/RLS where operationally supportable, encrypt backups and sensitive fields with managed key rotation, set processor contracts and access reviews, and define retention, deletion, export, and consent-withdrawal workflows. Continue collecting only approximate worker location.

### Phase 4 — Real payments, messaging, and attendance (not implemented)

Select approved providers before adding integrations. Add signed and timestamp-checked webhooks, durable idempotency/replay protection, separate collection/payout state machines, reconciliation, and immutable payment events. For real worker attendance, hash short-lived assignment-bound codes at rest, rate-limit verification, record all attempts and UTC timestamps, and require reviewed corrections. Current attendance codes are pilot simulator values stored in SQLite; the simulator is not evidence of production attendance security.

### Phase 5 — Operations and continuous assurance (partially documented)

Deploy behind HTTPS/TLS 1.2+, a trusted reverse proxy/WAF and DDoS controls; configure private database networking, a secret manager, least-privilege filesystem access, non-root containers, dependency and container scanning, encrypted backups, tested recovery, centralized alerting, and runbooks. Expand integration tests to cover every API role/resource pair, reset-token reuse, authorization failures, payment replay, and attendance-code reuse before launch.

## India privacy and incident-response review

This is an engineering assessment, not legal advice. Applicability depends on the operating entity, purpose, user geography, data flows, processors, and current commencement notifications; obtain Indian privacy and payments counsel before launch.

- MeitY's commencement notification stages the DPDP Act. As of 28 November 2026, sections 3–17 and most substantive obligations are scheduled for 18 months after 13 November 2025 (13 May 2027); sections 6(9) and 27(1)(d) have a one-year commencement date. The DPDP Rules 2025 also have phased commencement: Rules 1, 2, and 17–21 took effect on publication, Rule 4 is scheduled after one year, and Rules 3, 5–16, 22, and 23 after 18 months. Plan now for standalone plain-language notices, purpose-specific consent, withdrawal and rights handling, access controls, encryption/masking, audit visibility, processor safeguards, breach notification, and retention/deletion. Verify future amendments and commencement notices before launch. [DPDP Act commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) · [DPDP Rules 2025 Gazette](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
- CERT-In's 28 April 2022 directions require applicable entities to report listed cyber incidents within six hours, maintain secure ICT logs for a rolling 180 days in India, synchronize clocks, and designate a point of contact. Rule 6 of the DPDP Rules separately specifies one-year retention for certain personal-data breach detection logs when that rule commences; counsel should resolve the applicable retention schedule and avoid indiscriminate personal-data logging. [CERT-In directions](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf) · [CERT-In directions index](https://www.cert-in.org.in/Directions70B.jsp)
- Review the IT Act 2000 and applicable rules (including whether the SPDI Rules or intermediary rules apply to the actual service), employment and marketplace obligations, and any payment-provider/RBI or card-scheme duties with counsel and the selected provider. No payment-compliance claim is made here; no live provider exists in this codebase.
- The app stores worker phone numbers, approximate coordinates, names, hotel access-request contacts, and staffing/payment/attendance records. The current code has no retention schedule, user data export/deletion workflow, full privacy notice, designated privacy contact, or breach-notification workflow. Add these based on counsel's mapping of roles and legal bases before collecting real worker data.

## Verification and limits

The security suite covers the new request and rate-limit helpers and runs API integration flows against a temporary SQLite database. It checks unauthenticated denial, production session cookies and logout, CSRF rejection, login throttling, SQL-injection-shaped login input, cross-hotel shift access, response headers, and deployment trace exclusions. It does not cover every API route or role combination. No production deployment, reverse proxy, TLS configuration, backups, secrets, payment provider, or third-party processors were inspected. No destructive or production penetration test was run.
