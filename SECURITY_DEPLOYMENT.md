# ShiftTag deployment security checklist

Use this checklist before any internet-accessible pilot. The current repository is a local pilot; open items are launch blockers, not features already supplied by the code.

## Application and identity

- [ ] Set `NODE_ENV=production`, `SHIFTTAG_SANDBOX=false`, `SHIFTTAG_SANDBOX_RESET_LINKS=false`, and `SHIFTTAG_PAYMENT_MODE=sandbox` until a provider has been approved and integrated.
- [ ] Replace the demo database with a managed production database and a reviewed migration. The current app supports local SQLite only and does not support horizontal scaling.
- [ ] Replace demo account credentials. Store the initial admin password in a secret manager; do not put production values in `.env.example`, source control, or build logs.
- [ ] Add MFA for administrator and hotel-manager accounts, and verify worker phone numbers before worker identity or attendance functions are enabled.
- [ ] Pin and validate Node.js 24.7+ for the built-in Argon2id API (release-candidate status in the tested runtime); verify legacy scrypt accounts upgrade at sign-in.
- [ ] Define least-privilege operations roles. The app currently has only `admin` and `hotel_manager` roles.
- [ ] Add integration tests that prove hotel managers cannot read or mutate another hotel's shifts, workers, assignments, messages, support cases, or payments.
- [ ] Configure an external email/SMS channel for password resets. Production currently has no reset-delivery provider.
- [ ] Add shared rate-limit storage and account/IP throttles at the trusted edge. The app-level counters are in-memory and per-process; they do not coordinate replicas or restarts.
- [ ] Confirm the reverse proxy strips caller-supplied forwarding headers and sets trusted client IP metadata. Do not trust raw `X-Forwarded-For` from the internet.

## Network and runtime

- [ ] Terminate HTTPS at a managed edge using TLS 1.2 minimum, preferably TLS 1.3; redirect HTTP to HTTPS and verify certificate renewal.
- [ ] Validate HSTS behavior for the actual hostname and subdomains before adding `includeSubDomains` or preload.
- [ ] Configure a WAF, DDoS protection, secure DNS, firewall allowlists, and private database access.
- [ ] Store production secrets in a managed secret store; rotate credentials and document revocation. Never build secrets into client bundles.
- [ ] Build a minimal container, run as a non-root user, use a read-only filesystem where feasible, and scan images and infrastructure configuration.
- [ ] Pin and update dependencies through automated review. Review `npm audit`/Snyk-equivalent alerts and run Trivy or an equivalent image scan in CI.
- [ ] Preserve per-request IDs and security events in centralized logs. Configure alerting for repeated login failures, authorization denials, reset activity, payment anomalies, and unusual traffic.
- [ ] Keep sensitive values out of logs: passwords, OTPs, reset/session tokens, payment secrets, raw attendance codes, full phone numbers, and exact personal locations.

## Data, recovery, and provider integrations

- [ ] Approve a data inventory, retention schedule, deletion process, privacy notice, consent withdrawal flow, and data-principal request process with counsel.
- [ ] Encrypt database storage and backups, restrict backup access, rotate encryption keys, and test a restore into an isolated environment.
- [ ] Define RPO/RTO and document a disaster-recovery exercise. The local SQLite file and WAL are not a backup strategy.
- [ ] Choose an approved payment provider before implementing collection or payouts. Verify webhook signatures and timestamps, replay protection, idempotency, reconciliation, and immutable provider events. Never treat a frontend redirect as payment confirmation.
- [ ] Choose a WhatsApp/SMS provider and implement signed webhook verification, opt-out handling, message delivery status, and secret rotation.
- [ ] Replace simulator attendance with short-lived, assignment-bound, hashed one-time codes, attempt throttling, immutable audit events, UTC timestamps, and manager-approved corrections.
- [ ] Contractually review data processors and subprocessors, locations, breach assistance, deletion, and audit rights.

## Security validation

- [ ] Run the security unit suite: `npm run test:security`.
- [ ] After a production build, run API/deployment integration checks: `npm run test:security:integration`.
- [ ] Run `npm run typecheck` and `npm run build` on the release commit.
- [ ] Add API integration tests for authentication bypass, reset-token reuse, session expiry/revocation, RBAC, BOLA/IDOR, cross-tenant leakage, CSRF, brute-force controls, payment replay/idempotency, and attendance reuse.
- [ ] Run dependency, secret, static, container, and infrastructure scanning in CI. Run OWASP ZAP against a non-production deployment only.
- [ ] Map controls to OWASP ASVS and review exceptions before launch. Do not scan or load-test production without a written operational window and safeguards.

## India legal and incident readiness

- [ ] Have Indian counsel assess the DPDP Act and phased DPDP Rules commencement, IT Act and applicable rules, CERT-In directions, employment/marketplace requirements, and provider-specific payment obligations.
- [ ] Confirm the organization-specific CERT-In Point of Contact, incident classification, reporting route, evidence retention, and 24x7 escalation coverage.
- [ ] Keep clocks synchronized. Where applicable, meet CERT-In's six-hour incident reporting and 180-day secure ICT log requirements; separately assess the DPDP Rules' one-year logs when Rule 6 commences.
- [ ] Approve the incident response runbook in `SECURITY_INCIDENT_RESPONSE.md` and exercise it with the engineering, operations, privacy, legal, and provider contacts.

Completion of this checklist is an operational gate; the code changes alone do not establish legal compliance or production readiness.
