# ShiftTag security incident response guide

This runbook is an operational starting point for the local pilot. Before launch, assign named on-call owners and verify the actual hosting, database, payment, and messaging provider procedures. Do not delay containment while determining legal reporting duties.

## Incident triggers

Use this guide for suspected account takeover, leaked credentials or reset links, cross-hotel data access, personal-data exposure, lost or altered attendance/payment records, malicious API traffic, database or backup loss, malware, or provider compromise.

## Response sequence

1. **Open an incident record.** Record who detected it, detection time in UTC and IST, affected systems, request IDs, known accounts/resources, observed indicators, and the current business impact. Keep a timestamped action log.
2. **Page the incident lead and specialists.** Bring in engineering, operations, privacy/legal, and the affected provider contact. Assign one incident commander and one communications owner.
3. **Preserve evidence.** Export relevant application, reverse-proxy, host, database, identity, and provider logs to access-controlled immutable storage. Record collection time, source, operator, and integrity hash. Preserve the affected database and WAL files before repair. Do not include passwords, OTPs, raw session/reset tokens, or unnecessary personal data in the incident channel.
4. **Contain the access path.** Disable affected accounts, revoke sessions/reset tokens, rotate exposed secrets, block malicious traffic at the edge, or isolate affected hosts. If a payment credential or provider integration is involved, use the provider's emergency suspension process. Preserve enough service for safe operations where possible.
5. **Scope and eradicate.** Identify the initial entry point, persistence, accounts and tenants accessed, personal data involved, payment and attendance state changes, and impacted backups/processors. Patch the root cause, remove persistence, rotate credentials and keys, and verify tenant boundaries before reopening access.
6. **Assess notification obligations.** Privacy/legal counsel decides whether and how to notify affected people, the Data Protection Board, CERT-In, law enforcement, payment networks, customers, or processors. CERT-In's 28 April 2022 directions require applicable entities to report specified cyber incidents within six hours of noticing or being informed. Record the decision, rationale, owner, and deadline even if counsel concludes a report is not required.
7. **Recover safely.** Restore only from a verified clean backup, rotate impacted credentials, re-enable access gradually, and monitor for recurrence. Reconcile any payment or attendance state against authoritative provider or manager evidence; never infer success from a screenshot or frontend response.
8. **Close and improve.** Publish an internal timeline, root cause, affected data/systems, containment and recovery actions, notifications, and corrective owners/dates. Add regression tests and update the threat model, deployment checklist, and response contacts.

## First-hour checklist

- [ ] Start a UTC/IST timeline and incident command channel with restricted membership.
- [ ] Preserve relevant logs, request IDs, database/WAL state, and provider evidence.
- [ ] Revoke compromised sessions and reset tokens; disable affected accounts if needed.
- [ ] Rotate secrets through the secret manager and notify affected providers using verified contacts.
- [ ] Block or isolate the attack path while preserving evidence.
- [ ] Determine whether personal data, payment state, or attendance records were accessed or changed.
- [ ] Contact the designated privacy/legal and CERT-In Points of Contact to assess deadlines.

## Evidence and communication handling

Store evidence in a restricted location with access logging and integrity checks. Keep a separate copy from the affected environment. Use approved channels for external communications; do not publish affected worker or hotel details in general support channels. Record decisions and preserve copies of notices sent. Minimize personal data in all notes.

## India-specific timing reference

CERT-In's published Directions identify specified reportable cyber incidents and require reporting within six hours for covered entities; they also require secure rolling 180-day ICT log retention in India and a designated Point of Contact. The DPDP Rules 2025 include a separate personal-data breach notification process and one-year log provisions on their phased commencement schedule. Counsel should determine the applicable reporting and retention obligations for the specific incident and organization. See [CERT-In directions](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf) and the [MeitY DPDP Rules 2025 Gazette](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf).
