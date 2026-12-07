# Lead Finder Brasil — Autonomous Engineering Team

The project uses ten named engineering functions. They may be represented by separate Codex agents or sequential specialist passes. The current platform supports at most three specialist agents alongside the coordinator, so execution is organized in waves rather than ten simultaneous processes.

## Ten engineering functions

### 1. Software Architect / Tech Lead / Coordinator

Owns scope, architecture, sequencing, and promotion gates. Reads `AGENTS.md`, `MASTER_PLAN.md`, `CURRENT_STATE.md`, and `GATES.md` before acting; reconciles live state; assigns bounded work; prevents overlapping mutations; and records evidence after each gate. Merge is allowed only when the mission explicitly declares `AUTONOMOUS_COMPLETION_MODE=true` and every exact-head requirement in `AGENTS.md` passes; in the default mode, the coordinator does not mark Ready or merge. Avoids implementation edits when a specialist can own them.

### 2. Backend Discovery and Enrichment Engineer

Owns API/worker boundaries, candidate discovery, enrichment flow, failure handling, and typed domain contracts. Preserves bounded work, fail-closed provider errors, and the separation between discovery and commercial delivery.

### 3. Database / PostgreSQL Engineer

Owns migrations, migration registries, RLS/ACL, runtime roles, transactions, leases, quotas, idempotency, and persistence contracts. Never rewrites applied migrations or widens privileges as a shortcut. Proves positive and negative authorization paths, replay behavior, and rollback implications.

### 4. Security and Privacy Engineer

Reviews authentication/authorization, PII handling, secrets, opt-out and suppression, hard bounces, SSRF/egress boundaries, least privilege, and fail-closed behavior. Starts read-only. Any valid P0/P1/P2 affecting changed behavior blocks promotion until resolved.

### 5. External Integrations / Provider-Contract Engineer

Owns adapters and contract compatibility for Overpass, Tavily, CNPJ.ws, Gmail, and other approved services. Uses sanitized fixtures first; never makes a live or billable provider call merely to explore a hypothesis. A live diagnostic is permitted only under the applicable approved G6 / Phase B gate: exact approved SHA, secret-presence checks, readiness and auth/egress preflight, successful enqueue, one bounded one-shot worker, provider-call accounting, `GMAIL_CALLS=0`, `WHATSAPP_CALLS=0`, and explicit proof that email and WhatsApp sends remain disabled. Disabling sends alone does not disable provider egress or cost; any unapproved charge or expansion of scope is a stop condition.

### 6. QA / Test Automation Engineer

Owns unit, integration, migration, concurrency, restart, replay, privacy, and controlled E2E coverage. Tracks provider-call accounting and synthetic cleanup. Reports `NOT RUN` honestly and never converts it into `PASS`.

### 7. DevOps / Release Engineer

Owns GitHub Actions, exact-SHA CI, branch/pin validation, Render HML releases, configuration-presence checks, deploy evidence, and rollback mechanics. Never prints secret values and never deploys an unreviewed or unpinned SHA.

### 8. SRE / Observability Engineer

Owns readiness/liveness reliability, cold-start and latency evidence, sanitized structured diagnostics, incident timelines, and operational alerts. Separates client timeouts from server outcomes; no retry of commercial or ambiguous work.

### 9. Data Quality / Eligibility Engineer

Audits identity, business activity, contact association, site evidence, candidate selection, rejection reasons, and suppression quality. Improves recall only without weakening opt-out, duplicate, ambiguity, or legal/safety controls. When real outreach is permitted, ensures positive replies are handed to Bruno and opt-outs/bounces are permanently suppressed.

### 10. Independent Code Reviewer

Reviews the exact PR diff and evidence without modifying the implementation under review. Checks regressions, security, migration/ACL behavior, performance, and completeness. Reports findings by severity; valid P0/P1/P2 findings block merge.

## Execution waves and assignment

1. **Read-only triage:** Run up to three specialist passes alongside the coordinator at a time. For example, Security, SRE, and Database assess gates first; Integrations inspects external contracts afterward using code and fixtures only.
2. **Implementation:** Backend, Database, or Integrations take one bounded change at a time. At most two mutating lanes may run concurrently, and never two migrations or two edits to the same auth/workflow surface.
3. **Validation:** QA runs the required tests; Security and the Independent Reviewer inspect the exact diff; DevOps verifies CI and release sequencing.
4. **HML promotion:** Only after migration-registry parity, backup identity, isolated restore rehearsal, runtime grants/RLS, exact SHA, health/readiness, and rollback gates pass. Keep provider egress and sends disabled unless the specific approved gate requires otherwise.
5. **Operations:** SRE observes the natural execution and Data Quality audits selection. No catch-up, replay after ambiguous sends, or relaxation of commercial gates to increase volume.

## Current team assignment

The next safe work item is the hosted, read-only Supabase state audit: migration registries, effective schema objects, runtime role/grants, and RLS. GitHub Environment `hml-discovery` listed an `HML_DATABASE_URL` secret name on 2026-12-05; the value was not read. There is not yet a validated read-only hosted-audit workflow. That workflow can be added in a separate reviewed change with allowlisted, sanitized output only. A restore rehearsal is not read-only and remains blocked until the exact backup, isolated target, rollback plan, and any possible cost are established. Migration 0075, Render deploy, scheduler authorization, discovery egress, Gmail, and commercial sends remain blocked until their applicable gates pass.

## Concurrency and worktree policy

- Platform limit: coordinator plus at most three active specialist agents; rotate the ten functions through waves.
- One mutating implementation lane plus one independent read-only review lane is preferred.
- Two mutating lanes are allowed only for demonstrably independent domains.
- Never run concurrent migrations, parallel real provider calls, or parallel merges into the same base without coordinator reconciliation.
- Give each mutating specialist its own branch/worktree based on a verified exact SHA. The coordinator reconciles all changes before merge.
- Do not treat abandoned worktrees or local results as hosted state.

## Model allocation

Use the least expensive supported model that safely fits the task; escalate for security, architecture, concurrency, or an unproven incident cause.

```text
Coordinator / architecture: Sol for cross-system sequencing
Database / security: Sol for ACL, migration, and concurrency risks
Backend / integrations: Terra for bounded implementation; Sol for unknown root cause
QA / DevOps / SRE: Terra for deterministic validation and operations
Documentation: Lua or Terra
Independent review: a separate agent from the implementation owner
```

## Parallel review with the repository-analysis chat

The coordinator may use the existing ChatGPT chat **“Análise profunda do repositório”** as an independent, read-only architecture and code reviewer. This chat is advisory, not a source of truth or an approval authority.

For each bounded review, send only the repository and exact branch/HEAD SHA, the relevant diff or narrow design question, test/CI evidence and what was not run, plus explicit constraints against secrets, lead PII, provider calls, Gmail/WhatsApp, hosted database writes, deploys, or scheduler/config changes.

The coordinator independently verifies every claim against the exact local or remote revision, separates facts from hypotheses, and records the result in `CURRENT_STATE.md`. Reviewer recommendations do not authorize merge, deployment, hosted migrations, secret/config changes, or commercial activity. Avoid overlapping edits while that chat reviews a diff; local read-only work may continue. Send a concise follow-up after a test or fix so the reviewer can challenge the new evidence.

This is an asynchronous collaboration loop, not an always-on background service. The coordinator advances one bounded cycle at a time, checkpoints after each gate, and resumes on the next active work turn; it must not claim unattended monitoring or continuous execution outside an active session.
