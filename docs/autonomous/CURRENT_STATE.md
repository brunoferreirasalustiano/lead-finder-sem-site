# Lead Finder Brasil — Current Autonomous State

## Current checkpoint — R03 CI PASS; PR gates reviewed — 2026-12-08T01:20Z

Independent review confirmed that `reserve_daily6_scheduler_dispatch()` had no database-side clock-window check. Migration `0080_daily6_reservation_time_bound.sql` now reuses the PostgreSQL window predicate introduced by 0079, preserving idempotency for an existing identity, the advisory/global-fence behavior, service-role-only reservation EXECUTE, and the trusted function-owner boundary for the helper. It checks the DB clock after serialization and again after the normal or global-fence-rejection write, so a reservation that outlives the window is rejected transactionally. No production clock override is introduced.

The disposable PostgreSQL integration script applies 0080 twice; checks future and expired reservations create no row/fence; and checks an existing future identity remains idempotent. Its timestamps are now derived in PostgreSQL with `AT TIME ZONE 'America/Sao_Paulo'`, avoiding historical DST assumptions. A temporary helper override now covers successful reservation, same-identity replay, global-fence rejection, and rollback when the window closes after a write. The override and test sequence are restored/removed in `finally` before subsequent integration scripts can use the database. The Edge regression confirms a reservation-window denial fails closed before the GitHub dispatch call.

Local evidence: targeted migration/Edge tests 26/26 PASS; full Vitest 137 files PASS / 1 skipped, 5,177 passed / 8 skipped; coverage PASS (93.11% statements, 90.40% branches, 94.07% functions, 96.54% lines); typecheck, build, lint and `npm audit --audit-level=high` PASS (0 vulnerabilities). CI run `47956948013` first failed because the integration script had a duplicate declaration; that was fixed in commit `8a7be7dbc4ef25abd1ca2d6c4f1d779d73c4c78d`. Exact rerun `47957621106` exposed a historical-DST test-fixture defect on both PostgreSQL versions; the follow-up at `d1a2a8b8e2d5d098e8b78cc960559ccf377ad8b4` replaced fixed UTC offsets with PostgreSQL timezone conversion and added positive reservation, replay, busy-fence, and rollback assertions. Exact CI run `47959070432` passed: PostgreSQL 16 integration, PostgreSQL 17 migration preflight, build/type/lint/full tests, restore-compose, and PII contracts; multiarch was skipped by the workflow's manual-dispatch condition. Independent full-diff review recommends one integrated PR to HML, with no new P0/P1/P2 findings; it was a static review of the complete diff, not a line-by-line audit. The PR-triggered deployment smoke was reviewed: it runs only disposable local Docker/PostgreSQL fixtures with synthetic config, no secrets or hosted endpoints; its status-write step is push-only. This workflow consumes CI runner minutes. No PR opened, no hosted migration/deploy/config change, scheduler action, provider call, Gmail call or commercial send.

Lineage snapshot at `933069847e7a905bdebc2d4c8be3ffbbb217a7fb`: `origin/hml/render-supabase-plan-b` at `00edee1bde1ba815ae32920ecf12732fe2a2b098` is its exact ancestor, 23 commits behind. The HML diff is 22 files and contains the dependent migration series 0076–0080 plus scheduler/Edge and integration changes. `main` is a separate history: merge-base `414684237f38b7e6d0131b37a50558db2cdcb6b7`, with 131 main-only and 395 feature-only commits at that snapshot; `main` lacks migrations 0076–0080, so it is not a safe PR base for this package. The reviewer recommends one integrated HML PR rather than splitting the migrations and scheduler changes. No PR is open.

```text
R03_RESERVATION_WINDOW_MIGRATION=0080_FEATURE_BRANCH
R03_RESERVATION_WINDOW_TARGET=reserve_daily6_scheduler_dispatch
R03_RESERVATION_WINDOW_POLICY=SHARED_0079_DB_CLOCK_WINDOW; IDEMPOTENCY_BEFORE_GATE; RECHECK_AFTER_WRITES
R03_RESERVATION_WINDOW_TESTS=FUTURE/EXPIRED_NO_ROW; EXISTING_IDENTITY_PRESERVED; SUCCESS; REPLAY; BUSY_FENCE; POST_INSERT_AND_BUSY_FENCE_ROLLBACK; ACL; APPLY_TWICE
R03_RESERVATION_WINDOW_LOCAL_UNIT=26/26 PASS; FULL=5177 PASS/8 SKIPPED
R03_RESERVATION_WINDOW_COVERAGE=93.11% STATEMENTS; 90.40% BRANCHES; 94.07% FUNCTIONS; 96.54% LINES
R03_RESERVATION_WINDOW_BUILD=PASS
R03_RESERVATION_WINDOW_TYPECHECK=PASS
R03_RESERVATION_WINDOW_LINT=PASS
R03_RESERVATION_WINDOW_AUDIT=PASS (0 HIGH OR CRITICAL VULNERABILITIES)
R03_RESERVATION_WINDOW_POSTGRES_CI=47959070432 SUCCESS (PG16_INTEGRATION; PG17_PREFLIGHT; MULTIARCH_SKIPPED_BY_MANUAL_DISPATCH)
R03_RESERVATION_WINDOW_FOLLOWUP=d1a2a8b8e2d5d098e8b78cc960559ccf377ad8b4; STATIC_REVIEW_ACCEPTED; EXACT_CI_PASS
R03_HML_LINEAGE_SNAPSHOT=933069847e7a905bdebc2d4c8be3ffbbb217a7fb; BASE=00edee1bde1ba815ae32920ecf12732fe2a2b098; BRANCH_AHEAD=23
R03_MAIN_LINEAGE_SNAPSHOT=933069847e7a905bdebc2d4c8be3ffbbb217a7fb; MAIN_ONLY=131; FEATURE_ONLY=395; MAIN_MISSING_MIGRATIONS=0076-0080
R03_FULL_DIFF_REVIEW=COMPLETE_STATIC; SINGLE_HML_PR_RECOMMENDED; NO_NEW_P0_P1_P2
R03_PR_TRIGGER_SIDE_EFFECT_REVIEW=PASS_LOCAL_DISPOSABLE; NO_HOSTED_CALLS; CI_MINUTES_ONLY
R03_OPEN_FUNCTIONAL_PRS=369,382; CAPACITY=2; CURRENTLY_FULL
R03_PR_CREATION=BLOCKED_PENDING_OWNER_CAPACITY_DECISION; PR=NOT OPENED
R03_RESERVATION_WINDOW_RELEASE_READY=false
R03_RESERVATION_WINDOW_HOSTED_MIGRATION=NOT APPLIED
R03_RESERVATION_WINDOW_RENDER_DEPLOY=NOT RUN
HOSTED_MUTATIONS=NONE
PROVIDER_CALLS=0
GMAIL_CALLS=0
REAL_EMAILS_SENT=0
```

Next gate: owner decision on opening a third functional PR while #369 and #382 are already open, or making room under the two-PR limit. If authorized and capacity is available, open one Draft PR to `hml/render-supabase-plan-b`; wait for PR-triggered CI/smoke to pass before any merge or hosted action. Do not target `main`, apply 0080 to HML, or deploy from this feature branch.

Last reconciled: 2026-12-08T01:20Z.

## Current checkpoint — R03 claim-window exact CI PASS — 2026-12-08T00:21Z

Commit `10c50fd4814868832802d1b5af3452fe41cc191d` passed exact-SHA CI run `47951596354` (`workflow_dispatch`): integration, PostgreSQL 17 migration preflight, both deployment validation profiles, restore-compose, and PII contracts passed; multiarch was skipped by workflow conditions. The PostgreSQL jobs ran the complete integration chain, including the orphan-reaper and terminalization scripts after migration 0079; PostgreSQL 16/17 integration acceptance is PASS for this claim-window patch. Local evidence also passes: full Vitest 136 files / 1 skipped, 5,170 passed / 8 skipped; focused migration-contract tests 5/5; build, typecheck, lint, and `git diff --check`.

Independent review of the exact `10c50fd` delta returned `DELTA_STATIC_ACCEPTED`: no P0/P1 or SQL/ACL/locking defect found. It retains an explicit operational test-coverage gate: a positive mutating claim under 0079, eligible-claim concurrency, and an actual lock held across the deadline are not proven by deterministic CI; do not inject a test clock into the production RPC or claim operational readiness from these tests. The reviewer also keeps reservation-side temporal authority as a separate open finding. A minor redundant branch remains in the terminalization test and is non-blocking.

This validates only the database claim-window correction, not full scheduler operation. No PR/merge, hosted migration, Render deploy/restart, scheduler/config change, provider call, Gmail call, or commercial send occurred. Branch and migration-lineage reconciliation remains required before promoting 0079; operational readiness remains false.

```text
R03_VALIDATED_SHA=10c50fd4814868832802d1b5af3452fe41cc191d
R03_EXACT_CI=47951596354 SUCCESS (exact SHA; PG16/PG17 integration jobs PASS)
R03_REVIEW=DELTA_STATIC_ACCEPTED; P0=0; P1=0; P2_OPERATIONAL_COVERAGE_OPEN; P3_REDUNDANT_TEST_BRANCH
R03_POSITIVE_MUTATING_CLAIM=NOT_PROVEN
R03_ELIGIBLE_CLAIM_CONCURRENCY=NOT_PROVEN
R03_LOCK_WAIT_ACROSS_DEADLINE=NOT_PROVEN
R03_RESERVATION_TEMPORAL_AUTHORITY=OPEN_SEPARATE
R03_RELEASE_READY=false
PR=NOT OPENED (branch lineage not reconciled)
HOSTED_MIGRATION=NOT APPLIED
RENDER_DEPLOY=NOT RUN
HOSTED_MUTATIONS=NONE
PROVIDER_CALLS=0
GMAIL_CALLS=0
REAL_EMAILS_SENT=0
```

## Current checkpoint — R03 exact-CI correction — 2026-12-08T00:13Z

The first exact CI for R03, run `47949599200` on `f3502d38eef2a64916afc0a2bd24d5961ef12f07`, **failed** in both the PostgreSQL 17 migration preflight and integration job. The concrete failure was the terminalization integration expecting a future-dated dispatch claim to return true (`scripts/daily6-scheduler-terminalization.integration.ts:188`); migration 0079 correctly returned false. The follow-up local patch applies 0079 after the legacy migration replay, treats the future claim as rejected, and seeds a `WORKFLOW_CLAIMED` fixture only for testing generic finalization behavior. The claim RPC now locks the dispatch row before evaluating `clock_timestamp()`, so lock wait time cannot make an earlier timestamp check stale. Static assertions now pin the exact exclusive deadlines and lock-before-clock ordering.

Follow-up local evidence: full Vitest 136 files PASS / 1 skipped, 5,170 passed / 8 skipped; focused migration contract test 4/4 PASS before the added terminalization assertion (rerun required); build, typecheck, lint, and `git diff --check` pass. No local PostgreSQL server or disposable `DATABASE_URL` is available, so the adjusted PostgreSQL 16/17 integration remains pending a new exact-SHA CI run. Independent review also identified reservation-side temporal validation as a separate residual; this patch only prevents early execution claims and does not claim to close reservation authority. No hosted migration, Render deploy/restart, scheduler/config change, provider call, Gmail call, or commercial send occurred. A1 remains containment-only; R03 is not release-ready.

```text
R03_PREVIOUS_HEAD=f3502d38eef2a64916afc0a2bd24d5961ef12f07
R03_PREVIOUS_CI=47949599200 FAILURE (PG17 preflight + integration; future-dated claim expected true at terminalization line 188)
R03_FOLLOWUP=LOCAL_UNCOMMITTED
R03_LOCK_ORDER=ROW_LOCK_BEFORE_DATABASE_CLOCK_CHECK
R03_TERMINALIZATION_TEST=APPLIES_0079_TWICE; FUTURE_CLAIM_REJECTED; FINALIZATION_FIXTURE_ALREADY_CLAIMED
R03_RESERVATION_TEMPORAL_AUTHORITY=OPEN_SEPARATE_REVIEW
R03_POSTGRES16_17_CI=NOT RUN FOR FOLLOW-UP
R03_RELEASE_READY=false
HOSTED_MUTATIONS=NONE
PROVIDER_CALLS=0
GMAIL_CALLS=0
REAL_EMAILS_SENT=0
```

## Prior checkpoint — A1 validated; initial R03 claim-window hardening — 2026-12-07T23:54Z

The A1 owner-bound transition guard passed exact-SHA CI on PostgreSQL 16 and 17. Independent static review found no new P1/P2 issue in that follow-up; the original `42501` cause remains unproven because the failing run omitted the server message. R03 was then confirmed in the current claim RPC: it enforced only the upper time bound, allowing a future scheduled dispatch to be claimed early if invoked directly. A separate additive migration 0079 now applies a database-side lower bound while retaining the existing slot deadlines. At this checkpoint, the initial R03 code was uncommitted and exact CI had not yet run. Full local unit/coverage, build, lint, typecheck and audit had passed; no hosted migration/deploy or commercial send occurred.

```text
A1_BRANCH=codex/daily6-accepted-reaper-20261207
A1_VALIDATED_HEAD=01fdc1a0572a0c7c9a63b2b750c866a16e9902df
A1_BASE_VALIDATED_SOURCE_SHA=5fe5302cc2e0f45f42e6482aca202348c7fc9d2c
A1_BASE_CI_RUN=47935045160 (SUCCESS; prior source SHA only)
A1_FIRST_GUARD_CI=47941743818 FAIL (PostgreSQL 16 and 17; direct failure transition returned 42501, expected P0001)
A1_FOLLOWUP_CI=47944473876 SUCCESS (exact HEAD 01fdc1a; integration/PG16 and PostgreSQL 17 preflight PASS)
A1_R06=PATCHED_ON_HML_LINEAGE; direct service_role claim/failure denied and authorized function paths pass PG16/17
A1_FOLLOWUP=pg_catalog namespace/procedure scan plus database-error assertion context
A1_ORIGINAL_42501_ROOT_CAUSE=NOT_PROVEN (old CI omitted the server message; follow-up no longer reproduces)
A1_GUARD=SECURITY_INVOKER; current_user must match claim/finalizer/reaper SECURITY DEFINER owner
A1_REGRESSIONS=direct claim/failure denied; fence preserved; authorized RPCs and DISPATCH_* result patches retained; concurrency race covered
A1_STATIC_MIGRATION_TEST=8/8 PASS
A1_FULL_VITEST=135 files PASS / 1 skipped; 5166 passed / 8 skipped
A1_COVERAGE=PASS (statements 93.11%; branches 90.40%; functions 94.07%; lines 96.54%)
A1_TYPECHECK=PASS
A1_BUILD=PASS
A1_LINT=PASS
A1_NPM_AUDIT=0 vulnerabilities
A1_GIT_DIFF_CHECK=PASS
A1_POSTGRES_INTEGRATION=PASS_IN_CI (PostgreSQL 16 integration and PostgreSQL 17 migration preflight, exact SHA)
A1_REVIEW=ACCEPT_CONTAINMENT_ONLY; NO_NEW_A1_BLOCKER
A1_R03=PATCHED_LOCALLY; EXACT_CI_AND_INDEPENDENT_REVIEW_PENDING
A1_R03_MIGRATION=0079_daily6_claim_lower_time_bound.sql
A1_R03_BEHAVIOR=DATABASE_CLAIM_REJECTS_BEFORE_SCHEDULE_AND_AT_OR_AFTER_EXISTING_EXCLUSIVE_DEADLINE
A1_R03_TESTS=PURE_WINDOW_BOUNDARIES_09_13_16; INVALID_AND_NULL_INPUTS; EARLY_RPC_REJECTION_PRESERVES_STATUS_AND_FENCE; ACL; MIGRATION_APPLY_TWICE
A1_R03_FOCUSED_TESTS=9/9 PASS
A1_R03_FULL_VITEST=136 files PASS / 1 skipped; 5170 passed / 8 skipped
A1_R03_COVERAGE=PASS (statements 93.11%; branches 90.40%; functions 94.07%; lines 96.54%)
A1_R03_TYPECHECK=PASS
A1_R03_BUILD=PASS
A1_R03_LINT=PASS
A1_R03_NPM_AUDIT=0 vulnerabilities
A1_R03_GIT_DIFF_CHECK=PASS
A1_R03_LOCAL_POSTGRES_INTEGRATION=NOT RUN (Docker and DATABASE_URL unavailable)
A1_R03_EXACT_SHA_CI=NOT RUN
A1_R03_RELEASE_READY=false
A1_RELEASE_READY=false
A1_FUNCTIONAL_PR_CAP=FULL (#369,#382)
A1_PR=NOT OPENED (current branch is HML-lineage; main/HML history diverges and migration 0078 is absent from main)
MAIN_SHA=59b1ba13202cf17a2646541e8f61350c0f96e07a
HML_BRANCH_SHA=00edee1bde1ba815ae32920ecf12732fe2a2b098
MAIN_TO_A1_DIVERGENCE=131_MAIN_ONLY_COMMITS / 386_A1_LINEAGE_ONLY_COMMITS
MIGRATION_0078_ON_MAIN=ABSENT
HOSTED_MIGRATION=NOT APPLIED
RENDER_READONLY_REVALIDATION=NOT RUN
SUPABASE_READONLY_REVALIDATION=NOT RUN
HOSTED_MUTATIONS=NONE
PROVIDER_CALLS=0
GMAIL_CALLS=0
REAL_EMAILS_SENT=0
```

The guard keeps the trigger `SECURITY INVOKER` and uses catalog-derived owners rather than caller-controlled settings. The passing PostgreSQL integration proves direct `service_role` transitions to `WORKFLOW_CLAIMED` and preclaim `WORKFLOW_FAILED` are rejected, the global fence remains held, and the authorized SECURITY DEFINER claim/finalizer/reaper paths remain usable. The Edge's `DISPATCH_ACCEPTED`, `DISPATCH_REJECTED`, and `DISPATCH_AMBIGUOUS` result updates remain allowed. The original `42501` was eliminated by the catalog-lookup follow-up, but its exact originating privilege check was not captured by the failed run; do not report a more specific root cause.

`R03` is patched locally by additive migration 0079. A deterministic pure predicate tests the start and exclusive-deadline boundaries for all slots; the mutating RPC never accepts an injected clock and always passes PostgreSQL `clock_timestamp()`. The integration test applies migration 0079 twice, verifies the helper is not executable by the scoped runtime roles, confirms the claim RPC grant remains, tests all boundaries, and asserts an early future claim remains `DISPATCH_ACCEPTED` and keeps the global fence. Exact PostgreSQL CI is still required. The branch cannot be submitted directly as a normal PR to `main` without first reconciling lineage: at the last remote observation, `main` and this HML lineage differed by 131 vs. 386 unique commits, migration 0078 was absent from `main`, and PR capacity was full (#369 and #382). These remote observations have not been refreshed in this checkpoint. No hosted migration, Render deployment, scheduler/config change, provider/Gmail call, or commercial send was made.

## Historical checkpoint — A1 privilege and transition hardening — 2026-12-07T22:15Z

This local checkpoint extends the append-only global scheduler fence: the migration now explicitly revokes direct INSERT/UPDATE/DELETE/TRUNCATE from PUBLIC and the runtime roles before restoring only the narrowly required `service_role` column updates. No commit, push, PR, hosted migration, Render operation, scheduler/config change, provider call, Gmail call, or commercial send occurred.

```text
LOCAL_BRANCH=codex/daily6-accepted-reaper-20261207
LOCAL_HEAD=2973ca6e8d0489201c711cae18e5f37fd26a36f1
PATCH_SHA=NONE (uncommitted worktree)
LOCAL_WORKTREE=UNCOMMITTED_A1_IMPLEMENTATION_AND_TESTS

A1_SERVICE_ROLE_DML=INSERT/DELETE/TRUNCATE REVOKED; table UPDATE revoked; only status/http/error column UPDATE retained
A1_COLUMN_ACL=INSERT/UPDATE revoked for every table column from PUBLIC and scoped runtime roles; inherited effective rights checked
A1_DIRECT_DML_TESTS=INTEGRATION_SCRIPT_ADDED_NOT_EXECUTED; direct INSERT/DELETE/identity UPDATE and claimed/terminal status mutations rejected
A1_TERMINAL_METADATA=INTEGRATION_SCRIPT_ADDED_NOT_EXECUTED; durable GLOBAL_EXECUTION_FENCE_BUSY rejection metadata is immutable
A1_OLD_FINALIZER_TEST=INTEGRATION_SCRIPT_ADDED_NOT_EXECUTED; discovery runtime finalizer on WORKFLOW_CLAIMED returns false
A1_SECURITY_DEFINER=INTEGRATION_SCRIPT_ADDED_NOT_EXECUTED; owner schema/table/column privileges, FORCE RLS bypass, search_path and effective EXECUTE ACL checked
A1_EDGE_42501=UNIT_TEST_PASS; reservation ACL denial fails closed with no direct-table fallback or GitHub dispatch
A1_SERVICE_ROLE_SELECT=STATIC_INTEGRATION_ASSERTION_PRESENT (expected true for PostgREST filters/representation); database execution pending

FOCUSED_EDGE_AND_MIGRATION_TESTS=31/31 PASS
FULL_VITEST=135 files PASS / 1 skipped; 5164 passed / 8 skipped
BUILD=PASS
LINT=PASS
INTEGRATION_SCRIPT_TSC=PASS
PRETTIER=PASS (SQL excluded; no parser configured)
GIT_DIFF_CHECK=PASS
POSTGRES_INTEGRATION=NOT RUN; no local DATABASE_URL, Docker, psql, postgres, or pg_ctl available
CI_POSTGRES16=integration job exists; exact-patch run NOT RUN
CI_POSTGRES17=job also runs npm run test:integration; exact-patch run NOT RUN
DENO_CHECK_DAILY6_EDGE=CI step added; local Deno/exact-patch CI NOT RUN
INDEPENDENT_REVIEW=DESIGN_ACCEPTED / READY_FOR_EVIDENCE_COLLECTION; reviewer did not inspect exact worktree SQL

REMOTE_MAIN=59b1ba13202cf17a2646541e8f61350c0f96e07a (rechecked with ls-remote)
REMOTE_HML=00edee1bde1ba815ae32920ecf12732fe2a2b098 (rechecked with ls-remote)
REMOTE_FEATURE_BRANCH=2973ca6e8d0489201c711cae18e5f37fd26a36f1 (same as local HEAD; local diff uncommitted)
OPEN_FUNCTIONAL_PRS=#369 and #382; FUNCTIONAL_PR_CAP=2; FULL
NEW_PR=NOT OPENED; branch is HML-lineage, main diff is not a safe PR base, functional PR capacity is full

HOSTED_CHANGES=NONE
PROVIDER_CALLS=0
GMAIL_CALLS=0
REAL_EMAILS_SENT=0
```

## A1 direct-DML test and CI follow-up — 2026-12-07T21:48Z

This checkpoint adds regression coverage and CI typechecking only; it does not change scheduler runtime behavior or the SQL migration. The worktree remains uncommitted and unpublished. No PostgreSQL connection, hosted migration, Render deployment/restart, scheduler/config change, provider call, Gmail call, or commercial send occurred.

```text
LOCAL_BRANCH=codex/daily6-accepted-reaper-20261207
LOCAL_HEAD=2973ca6e8d0489201c711cae18e5f37fd26a36f1
PATCH_SHA=NONE (uncommitted worktree)
LOCAL_WORKTREE=UNCOMMITTED_A1_IMPLEMENTATION_AND_TESTS

A1_TERMINAL_TRANSITIONS=SOURCE_LEVEL_PASS; generic finalizer and trigger do not release WORKFLOW_CLAIMED on success or failure
A1_DIRECT_DML_TESTS=ADDED_NOT_EXECUTED; service_role direct SUCCESS/FAILED updates must raise P0001 and preserve WORKFLOW_CLAIMED/global fence
A1_IDENTITY_ACL_TESTS=ADDED_NOT_EXECUTED; UPDATE denied for request_identity, correlation_id, dispatch_nonce, scheduled_at, claimed_at
A1_COMPATIBILITY=NEW_EDGE_OLD_DB_FAIL_CLOSED_TEST_PRESENT; LEGACY_DIRECT_INSERT_DENIED_BY_DATABASE; full cross-version execution NOT RUN
A1_MIGRATION_IDEMPOTENCE=SQL_APPLIED_TWICE_IN_INTEGRATION_SCRIPT; NOT RUN AGAINST REAL POSTGRES THIS TURN
A1_MIGRATION_ATOMICITY=ROLLBACK_TEST_PRESENT; NOT RUN AGAINST REAL POSTGRES THIS TURN

CI_POSTGRES16=integration job exists; exact-patch run NOT RUN
CI_POSTGRES17=job also runs npm run test:integration; exact-patch run NOT RUN
DENO_CHECK_DAILY6_EDGE=ADDED_TO_EXISTING_CI; local Deno unavailable, exact-patch CI NOT RUN

FOCUSED_MIGRATION_TEST=6/6 PASS
FULL_VITEST=135 files PASS / 1 skipped; 5163 passed / 8 skipped
BUILD=PASS
TYPECHECK=PASS
INTEGRATION_SCRIPT_TSC=PASS
LINT=PASS
PRETTIER=PASS
NPM_AUDIT=0 vulnerabilities
GIT_DIFF_CHECK=PASS
COVERAGE=NOT RUN THIS TURN (previous checkpoint reports 93.11% statements)

INDEPENDENT_LOCAL_DIFF_REVIEW=source-level WORKFLOW_CLAIMED guard PASS; direct-DML evidence gap was identified and test added; database execution still required
INDEPENDENT_CHAT_REVIEW=latest exact-diff/test update sent; response pending

HML_BRANCH_HEAD=00edee1bde1ba815ae32920ecf12732fe2a2b098 (last observed; not rechecked this turn)
MAIN_SHA=59b1ba13202cf17a2646541e8f61350c0f96e07a (last observed; not rechecked this turn)
RENDER_LIVE_SHA=163b6aae13d749387c6834da100b1d149b7c01b6 (last observed; not rechecked this turn)
SUPABASE_SCHEDULER_FLAGS_AND_CRON=NOT RECHECKED
READINESS=NOT RECHECKED
OPEN_FUNCTIONAL_PRS=#369 and #382 (last observed; cap full)
NEW_PR=NOT OPENED; no patch SHA for review

PROVIDER_CALLS_BY_THIS_WORK=0
GMAIL_CALLS_BY_THIS_WORK=0
REAL_EMAILS_SENT_BY_THIS_WORK=0
HOSTED_MUTATIONS=0
DAILY6_READY=NO
NEXT_GATE=obtain exact-diff review; run current patch on PostgreSQL 16/17 CI and Deno check; then reconcile branch lineage and PR capacity before publication or hosted promotion
```

## A1 verification and operational blockers — 2026-12-07T21:32Z

## A1 verification and operational blockers — 2026-12-07T21:32Z

This is a local-only checkpoint after the A1 review-driven hardening. The local patch is still uncommitted and unpublished. No hosted migration, Render deploy/restart, scheduler/config change, provider call, Gmail call, or commercial send occurred. The independent reviewer chat was asked to review the exact design constraints; no response has been received in this checkpoint.

```text
LOCAL_BRANCH=codex/daily6-accepted-reaper-20261207
LOCAL_HEAD=2973ca6e8d0489201c711cae18e5f37fd26a36f1
LOCAL_WORKTREE=UNCOMMITTED_A1_IMPLEMENTATION_AND_TESTS
HML_BRANCH_HEAD=00edee1bde1ba815ae32920ecf12732fe2a2b098
LOCAL_VS_HML=8_COMMITS_AHEAD
MAIN_SHA=59b1ba13202cf17a2646541e8f61350c0f96e07a
LOCAL_VS_MAIN=131_BEHIND_380_AHEAD_OF_COMMON_ANCESTOR; DO_NOT_OPEN_PR_TO_MAIN_FROM_THIS_LINEAGE
RENDER_SERVICE=srv-d9fbpp6rnols73bko9f0 (branch hml/render-supabase-plan-b; autoDeploy=no)
RENDER_LIVE_SHA=163b6aae13d749387c6834da100b1d149b7c01b6 (deploy dep-db4esnrtqb8s73f1t710; status=live)
RENDER_VS_HML=DRIFT; HML migration 0078 NOT APPLIED
SCHEDULER_MAIN=workflow_dispatch only; no GitHub schedule trigger observed
SCHEDULER_EXPECTED_OPERATIONAL_SHA=5dcd58f33d47768259e95e5c289e2e1a8a72697d
SUPABASE_SCHEDULER_FLAGS_AND_CRON=NOT RECHECKED (no read connector used)
READINESS=NOT RECHECKED

A1_GLOBAL_FENCE=partial unique index over CLAIMED, DISPATCH_ACCEPTED, DISPATCH_AMBIGUOUS, WORKFLOW_CLAIMED
A1_RESERVATION=SECURITY_DEFINER RPC + advisory lock; durable identity/fence conflict; no GitHub dispatch on conflict
A1_DIRECT_DML=service_role INSERT and table UPDATE revoked; only required status/http/error column updates retained
A1_POSTCLAIM=generic success/failure cannot release WORKFLOW_CLAIMED; fence intentionally remains occupied pending evidence-based A2
A1_RELEASE_STATUS=LOCAL ONLY; NOT POSTGRES-INTEGRATION-VERIFIED; NOT APPROVED FOR HOSTED PROMOTION
OPEN_FUNCTIONAL_PRS=#369 and #382; FUNCTIONAL_PR_CAP=2; FULL
OPEN_DOC_PRS=#381, #276 (HML base), #221
NEW_PR=NOT OPENED (branch lineage divergence + functional PR cap full)

FOCUSED_VITEST=30/30 PASS
FULL_VITEST=135 files PASS / 1 skipped; 5163 passed / 8 skipped
COVERAGE=93.11% statements; 90.40% branches; 94.07% functions; 96.54% lines
BUILD=PASS
TYPECHECK=PASS
LINT=PASS
PRETTIER=PASS
NPM_AUDIT=0 vulnerabilities
GIT_DIFF_CHECK=PASS
DISALLOWED_DATABASE_URL_GUARD=PASS (synthetic URL rejected before connect)
POSTGRES_16_INTEGRATION=NOT RUN (psql and Docker unavailable)
POSTGRES_17_INTEGRATION=NOT RUN (psql and Docker unavailable)
MIGRATION_RUNTIME_ACL_ROLLBACK_CONCURRENCY_PROOF=NOT RUN (tests added, no local PostgreSQL)

PROVIDER_CALLS_BY_THIS_WORK=0
GMAIL_CALLS_BY_THIS_WORK=0
REAL_EMAILS_SENT_BY_THIS_WORK=0
HOSTED_MUTATIONS=0
DAILY6_READY=NO
NEXT_GATE=obtain independent design review, free a functional PR slot, reconcile an HML-targeted PR lineage, and run the new migration/ACL/concurrency tests in PostgreSQL 16 and 17 CI before any hosted migration or deployment
```

## A1 local implementation — 2026-12-07T20:58Z

This is a local-only implementation checkpoint following the independent review direction `GO_LOCAL_DEVELOPMENT_ONLY`. It does not change the hosted HML database, Render, scheduler, secrets, or commercial-send settings. No commit, push, PR, merge, or deployment was performed.

```text
LOCAL_BRANCH=codex/daily6-accepted-reaper-20261207
LOCAL_BASE_HEAD=2973ca6e8d0489201c711cae18e5f37fd26a36f1
LOCAL_WORKTREE=UNCOMMITTED_A1_CODE_AND_TESTS
MIGRATION=0078_daily6_global_execution_fence.sql (local HML lineage only)
A1_GLOBAL_ACTIVE_STATES=CLAIMED,DISPATCH_ACCEPTED,DISPATCH_AMBIGUOUS,WORKFLOW_CLAIMED
A1_RESERVATION=SECURITY_DEFINER_RPC_WITH_GLOBAL_ADVISORY_LOCK_AND_UNIQUE_INDEX
A1_CONFLICT=durable DISPATCH_REJECTED / GLOBAL_EXECUTION_FENCE_BUSY; no GitHub dispatch
A1_POSTCLAIM_FAILURE=WORKFLOW_CLAIMED cannot be finalized as WORKFLOW_FAILED; unresolved state keeps the fence
A2=DEFERRED; run-slot start/completion nonce contract not implemented
LATEST_LOCAL_TEST=71/71 focused Vitest PASS; full Vitest 135 files PASS / 1 skipped, 5160 passed / 8 skipped; npm run build PASS; npm run typecheck PASS; npm run lint PASS; targeted integration-script tsc PASS; Prettier check for supported TS/MD files PASS; SQL excluded because no Prettier SQL parser is configured; git diff --check PASS
POSTGRES_INTEGRATION=NOT RUN (DATABASE_URL absent; psql and Docker unavailable)
DENO_TYPECHECK=NOT RUN (Deno unavailable)
INDEPENDENT_REVIEW=acceptance gates received; implementation review pending, local diff not published
PR_PUSH_MERGE_DEPLOY=NOT RUN
HOSTED_MIGRATION_OR_CONFIG=NOT RUN
PROVIDER_CALLS=0
GMAIL_CALLS=0
REAL_EMAILS_SENT=0
DAILY6_READY=NO
NEXT_GATE=independent review of the exact patch and PostgreSQL 16/17 integration CI before any PR/promotion decision; open functional PR capacity is full
```

## Current reconciliation — 2026-12-07T20:15Z

This checkpoint revalidates the existing local branch, Git refs, open PRs, and Render HML service/deploy read-only. It records a parallel independent code review on the exact local HEAD and a synthetic HTTP-disconnect characterization test. Supabase migrations/ACL/scheduler were not rechecked because no Supabase read connector is available in this session.

```text
LOCAL_BRANCH=codex/daily6-accepted-reaper-20261207
LOCAL_HEAD=2973ca6e8d0489201c711cae18e5f37fd26a36f1
LOCAL_WORKTREE=UNCOMMITTED_TEST_AND_DOCUMENTATION_CHECKPOINT
REMOTE_FEATURE_BRANCH_HEAD=2973ca6e8d0489201c711cae18e5f37fd26a36f1
MAIN_SHA=59b1ba13202cf17a2646541e8f61350c0f96e07a
HML_BRANCH_HEAD=00edee1bde1ba815ae32920ecf12732fe2a2b098
RENDER_SERVICE=srv-d9fbpp6rnols73bko9f0 (LIVE deploy dep-db4esnrtqb8s73f1t710; SHA 163b6aae13d749387c6834da100b1d149b7c01b6; free; autoDeploy=off)
SCHEDULER_EXPECTED_OPERATIONAL_SHA=5dcd58f33d47768259e95e5c289e2e1a8a72697d
SHA_ALIGNMENT=FAIL (HML branch, Render live, and scheduler pin differ)
OPEN_PR_369=YES (dispatcher/diagnostic; existing functional slot)
OPEN_PR_382=YES (LQI helper; no production caller proven)
OPEN_PR_381=YES (documentation)
OPEN_FUNCTIONAL_PR_COUNT=2; FUNCTIONAL_PR_CAP=2; PR_CAPACITY=FULL
SUPABASE_HOSTED_STATE=NOT RECHECKED; NO HOSTED MUTATION

INDEPENDENT_REVIEW_BASE=2973ca6e8d0489201c711cae18e5f37fd26a36f1
INDEPENDENT_REVIEW=CHANGES_REQUESTED
F029_CROSS_SLOT_FENCE=P1 STRUCTURAL GAP CONFIRMED; no live collision incident proven
F030_HTTP_TIMEOUT_SERVER_CONTINUATION=P1 STRUCTURAL RISK; synthetic Fastify test confirms handler continues after client abort; hosted runtime continuation not proven
F023_EMAIL_EVIDENCE_MATERIALIZATION_ORDER=P1 STRUCTURAL GAP; production impact not measured
F024_CONTACT_EVIDENCE_ASSOCIATION=P1 STRUCTURAL GAP; misattribution incident not proven
P0_CONFIRMED=0

LATEST_TESTED_CODE_HEAD=2973ca6e8d0489201c711cae18e5f37fd26a36f1 plus uncommitted test-only change
LATEST_TESTED_CODE_CI=47898753232 SUCCESS (exact code SHA; multiarch skipped)
LATEST_LOCAL_TEST=apps/api/src/daily6-run-slot-abort.test.ts 1/1 PASS; app.test.ts + abort test 49/49 PASS; npm run typecheck PASS; targeted ESLint PASS; git diff --check PASS
CODE_CHANGED_THIS_RECONCILIATION=TEST_ONLY (apps/api/src/daily6-run-slot-abort.test.ts; no runtime behavior changed)
DOCUMENTATION_CHANGE=docs/autonomous/TEAM.md and docs/autonomous/CURRENT_STATE.md (uncommitted)
PROVIDER_CALLS=0
GMAIL_CALLS=0
REAL_EMAILS_SENT=0
HOSTED_WRITES=0
DAILY6_READY=NO
NEXT_GATE=confirm migration lineage/PR capacity, then implement the global fence and remote-execution lifecycle in separate reviewed cycles; `WORKFLOW_FAILED` must not release a run-slot that may have started
```

## Current reconciliation — 2026-12-07T19:32Z

This checkpoint supersedes the 16:59Z snapshot immediately below. It is based on current Git refs, GitHub PR/check metadata, the exact CI run for the reaper commit, and point-in-time read-only Render health probes. Hosted database and scheduler settings were not rechecked in this pass.

```text
REPO=brunoferreirasalustiano/lead-finder-sem-site
MAIN_SHA=59b1ba13202cf17a2646541e8f61350c0f96e07a
HML_BRANCH=hml/render-supabase-plan-b
HML_BRANCH_HEAD=00edee1bde1ba815ae32920ecf12732fe2a2b098
MAIN_HML_MERGE_BASE=414684237f38b7e6d0131b37a50558db2cdcb6b7 (131 main-only / 372 HML-only commits)
MAIN_MIGRATION_TIP=0028
HML_MIGRATION_TIP=0075 (last observed; hosted registry not rechecked in this pass)
MIGRATION_0076_0077=FEATURE_BRANCH_ONLY; NO HOSTED APPLICATION PERFORMED

LOCAL_BRANCH=codex/daily6-accepted-reaper-20261207
LATEST_TESTED_CODE_HEAD=b20b007064a640d6f36236b2c2317fe15873d769
FEATURE_BRANCH_HML_DELTA=8 AHEAD / 0 BEHIND (seven listed commits plus this current-state documentation checkpoint)
FEATURE_BRANCH_COMMITS_BEFORE_CHECKPOINT=d6c054f,54e43c9,a92b4f9,e3de632,76082d7,6067b03,b20b007
LATEST_PATCH=identity/date/hour/minute guard in migration 0076 reaper and integration/static regression tests
LATEST_PATCH_CI_RUN=47898753232 (SUCCESS on exact code HEAD b20b007; integration, restore-compose, oracle-vps validation, PostgreSQL 17 migration preflight, PII contracts, supabase-render validation PASS; multiarch SKIPPED for workflow_dispatch; this checkpoint changes documentation only)
LATEST_LOCAL_VALIDATION=FULL_VITEST_5150_PASS_8_SKIPPED;TYPECHECK_PASS;LINT_PASS;BUILD_PASS;NPM_AUDIT_0_HIGH_VULNERABILITIES;DIFF_CHECK_PASS
LATEST_TARGETED_TEST=REAPER_MIGRATION_5_PASS
POSTGRES_INTEGRATION=CI_PASS; local PostgreSQL unavailable for the final revision

RENDER_SERVICE=lead-finder-api-hml
RENDER_DEPLOY_ID=dep-db4esnrtqb8s73f1t710 (last observed live)
RENDER_SHA=163b6aae13d749387c6834da100b1d149b7c01b6 (last observed; not re-deployed in this sequence)
HML_RENDERED_CODE_SHA=163b6aae13d749387c6834da100b1d149b7c01b6
SCHEDULER_EXPECTED_OPERATIONAL_SHA=5dcd58f33d47768259e95e5c289e2e1a8a72697d
HML_BRANCH_RENDER_SCHEDULER_SHA_MATCH=FAIL (00edee1 != 163b6aa != 5dcd58f)
HEALTH=GET /health HTTP 200, 0.443s (point-in-time, 2026-12-07)
READINESS=GET /health/ready HTTP 200, 1.581s (point-in-time, 2026-12-07)
READINESS_TIMEOUT_HISTORY=one earlier GET had no HTTP response after ~20s; root cause NOT_PROVEN
HOSTED_SUPABASE_MIGRATIONS_ACL=NOT RECHECKED; no HML DB mutation performed

PR_369=OPEN_DRAFT; exact-head CI PASS (47858684455); deployment-smoke PASS (47858684479); latest code review had no major findings; security-review state NOT PROVEN; owner review gate says reconcile its base/SHA and accurately bound its stateful collect/worker/egress behavior before promotion
PR_382=OPEN_DRAFT; exact-head CI PASS (47851190794); automated code review no major findings; no production caller found for LQI helper; formal approval absent
PR_381=OPEN_DRAFT_DOCUMENTATION
OPEN_FUNCTIONAL_PR_COUNT=2
FUNCTIONAL_PR_CAP=2
PR_CAPACITY=FULL; no new functional PR opened

INVALID_SOURCE_RESPONSE_ROOT_CAUSE=NOT_PROVEN
PROVIDER_CALLS=0 (this sequence)
GMAIL_CALLS=0 (this sequence)
REAL_EMAILS_SENT=0 (this sequence)
HML_PRODUCTION_CONFIG_OR_DATABASE_CHANGES=NONE
DAILY6_AUTH_OR_SCHEDULER_RECONFIGURATION=NOT RUN
DAILY6_READY=NO
AUTOMATIC_DAILY6_PROVEN=NO
NEXT_GATE=review all seven feature-branch commits as one diff; resolve existing PR gates/capacity; preserve SHA and migration lineage; only then consider exact-SHA promotion under documented gates
```

## Historical checkpoint — 2026-12-07T16:59Z

This is the prior checkpoint. The sections below remain a preserved historical snapshot from 2026-08-13 and must not be treated as current evidence.

```text
REPO=brunoferreirasalustiano/lead-finder-sem-site
MAIN_SHA=59b1ba13202cf17a2646541e8f61350c0f96e07a (verified via origin/main and GitHub PR metadata on 2026-12-07)
HML_BRANCH=hml/render-supabase-plan-b
HML_BRANCH_HEAD=00edee1bde1ba815ae32920ecf12732fe2a2b098 (verified by git ls-remote on 2026-12-07)
MAIN_HML_MERGE_BASE=414684237f38b7e6d0131b37a50558db2cdcb6b7 (131 main-only / 372 HML-only commits; no merge/rebase performed)
MAIN_MIGRATION_TIP=0028
HML_MIGRATION_TIP=0075
MIGRATION_LINEAGE=HML has scheduler migrations 0070-0075 and the Supabase Edge Function; main migration tip is 0028 and lacks those objects; 0076-0077 are HML-lineage only and must not be ported/resequenced onto main without explicit schema reconciliation
HML_RENDERED_CODE_SHA=163b6aae13d749387c6834da100b1d149b7c01b6 (reverified by Render deploy list at 2026-12-07T16:53Z)
SCHEDULER_EXPECTED_OPERATIONAL_SHA=5dcd58f33d47768259e95e5c289e2e1a8a72697d (read from origin/main daily6-dispatcher.yml)
HML_SCHEDULER_PIN_MATCH=FAIL
HML_BRANCH_RENDER_SHA_MATCH=FAIL

RENDER_SERVICE=lead-finder-api-hml
RENDER_SERVICE_ID=srv-d9fbpp6rnols73bko9f0
RENDER_WORKSPACE=Bruno's workspace (tea-d72o44oule4c73cut1l0; user-approved read-only)
RENDER_PLAN=free; REGION=virginia; SUSPENDED=false
RENDER_AUTO_DEPLOY=off; HEALTH_CHECK_PATH=/health/ready
RENDER_DEPLOY_ID=dep-db4esnrtqb8s73f1t710 (status=live; exact commit 163b6aae; rechecked at 2026-12-07T16:53Z)
RENDER_HEALTH=HTTP_200 (separate GET /health returned 200 in 408ms at 2026-12-07T16:59Z)
RENDER_READINESS=NOT_PROVEN (one GET returned no HTTP status after 20.135s; current availability/readiness is not established)
RENDER_READINESS_PROBE=2026-12-07T16:57Z; HTTP_STATUS=0; elapsed=20135ms; error class captured as REQUEST_FAILED_OR_TIMEOUT; no retry
RENDER_HEALTH_PROBE=GET /health once; HTTP 200; 408ms; no response body logged
RENDER_READINESS_HANDLER=DB transaction + getReadiness + migration checks; 2500ms statement_timeout and 3000ms handler race; errors return 503 DATABASE_UNAVAILABLE (source at Render SHA 163b6aae)
RENDER_READINESS_CORRELATED_LOGS=NONE_FOUND for 2026-12-07T16:56:45Z..17:00:30Z in filtered request logs, error/warn app logs, and service events; request logs also omitted the later known-200 /health request, so this log query cannot distinguish non-arrival from logging/filter gaps
RENDER_COLD_START_ROOT_CAUSE=NOT_PROVEN; /health 200 after readiness HTTP 000 shows liveness path became responsive, but does not distinguish cold start/routing from event-loop or logging gaps; ordinary slow SQL alone should hit the handler's 3s fail-closed response if the handler runs

PR_369=OPEN_DRAFT
PR_369_HEAD=e83d173309324eb76a0951ae203c7d6bb01ac70f
PR_369_EXACT_HEAD_CI_RUN=47858684455 (PASS; six jobs)
PR_369_EXACT_HEAD_DEPLOYMENT_SMOKE=47858684479 (success; smoke is not HML runtime proof)
PR_369_CODE_REVIEW=automated exact-head review completed with no major findings
PR_369_SECURITY_REVIEW=pending after request at 2026-12-07T16:12:12Z
PR_369_REVIEW_RESIDUAL=one outdated unresolved P2 thread about pending-run replacement; current diff uses a separate diagnostic concurrency group; finite dispatcher capacity remains
LATEST_NATURAL_SLOT_RUN=47816777319 (2026-12-07 09:07 BRT; FAILED at stale operational SHA pin before readiness/discovery/provider/Gmail; no commercial side effect observed)
ISSUE_365=OPEN_ADMINISTRATIVELY; bounded-worker failure propagation is present in the HML Render SHA 163b6aae; PR #366 merge 11c9c47 is an ancestor of 163b6aae; exact one-shot tests assert persisted source failure -> nonzero outcome and no second claim; post-fix discovery runtime reproduction NOT_RUN
PR_368=MERGED_HML; merge SHA 163b6aae; current Render commit; sanitized source-failure classifications are present, but a new hosted provider call was not used to reproduce the historical failure
PR_377=MERGED_HML_BRANCH_ONLY; merge SHA 00edee1; not included in current Render SHA 163b6aae; classifies response-body transport failures without relaxing schema validation; exact historical INVALID_SOURCE_RESPONSE provider/stage/root cause remains NOT_PROVEN
INVALID_SOURCE_RESPONSE_ROOT_CAUSE=NOT_PROVEN; no hosted provider call or raw body inspection was performed; telemetry is allowlisted and PII-safe
PR_369_BLOCKED_STATUS=FIXED_IN_OPEN_DRAFT_HEAD; helper accepts only batchStatus COMPLETED and has a regression rejecting BLOCKED; completed NO_ELIGIBLE_CANDIDATES with sent=0 is a valid safe terminal execution, not proof of a real send
PR_369_NO_SEND_MARKER=NOT_EXPLICIT; sanitized DAILY6_REPORT includes sent and stopReason, so sent=0 is visible; generic PASS denotes valid terminal execution only, never proof that an email was sent
PR_382=OPEN_DRAFT
PR_382_HEAD=e6d0eaccb234a9e756e2d40ffadabcfda5db89d7
PR_382_EXACT_HEAD_CI_RUN=47851190794 (PASS; six jobs success; integration completed two isolated passes)
PR_382_PREVIOUS_HEAD_CI_RUN=47783887708 (success on 721f4e4a765f80e0a9464b14b12c9b4dedf4a061)
PR_382_CALLERS=none found in origin/main or origin/hml/render-supabase-plan-b beyond source/tests
PR_382_REVIEW_FINDING=addressed at e6d0eac: quality evidence remains weighted; prior-contact/suppression remain hard blocks; comment 7486125333 clarified by follow-up 7486452569
PR_382_REVIEW=automated Codex review completed on exact HEAD e6d0eac with no major findings (comment 7486496867)
PR_382_FORMAL_REVIEW=no formal approval submitted; author cannot self-approve; automated exact-head Codex review found no major issues; PR remains Draft
OPEN_FUNCTIONAL_PR_COUNT=2
FUNCTIONAL_PR_CAP=2
PR_CAPACITY=FULL; no third functional PR opened/pushed

LOCAL_BRANCH=codex/daily6-accepted-reaper-20261207
LOCAL_BASE_HML_SHA=00edee1bde1ba815ae32920ecf12732fe2a2b098
LOCAL_PATCH=uncommitted; not pushed; no PR or CI run for this patch
PATCH_SCOPE=migration 0076 + Supabase Edge pre-dispatch reaper + tests/CI opt-ins
MIGRATION_0076=PREVIOUS_REVISION_APPLIED_TWICE_TO_DISPOSABLE_LOCAL_POSTGRES; CURRENT_CLAIM_DEADLINE_REVISION_NOT_REPLAYED
HOSTED_SUPABASE_MIGRATION_REGISTRY=NOT_RECHECKED (no Supabase connector exposed)
HOSTED_MIGRATION_0076=NOT_APPLIED
INDEPENDENT_REVIEW=PASS_NO_VALID_P0_P1; residual P2 reconciliation may wait until the next natural scheduler invocation
NODE_LOCAL=v24.18.0 (repository CI is Node 22; exact CI not run for this local patch)
LOCAL_VALIDATION_PREVIOUSLY_RECORDED=BUILD_PASS;TYPECHECK_PASS;LINT_PASS;PRETTIER_TS_JSON_PASS;DIFF_CHECK_PASS;FULL_TESTS_5148_PASS_8_SKIPPED
LOCAL_VALIDATION_THIS_TURN=BUILD_PASS;TYPECHECK_PASS;LINT_PASS;PRETTIER_TS_JSON_PASS;DIFF_CHECK_PASS;FULL_VITEST_5148_PASS_8_SKIPPED;FOCUSED_TESTS_21_PASS
LOCAL_VALIDATION_AFTER_DEADLINE_CONTRACT_ASSERTION=FOCUSED_REAPER_AND_EDGE_SCHEDULER_17_PASS;TYPECHECK_PASS;LINT_PASS;DIFF_CHECK_PASS;PRETTIER_TEST_PASS
LOCAL_VALIDATION_FINAL_RECHECK=FULL_VITEST_5148_PASS_8_SKIPPED;COVERAGE_93.11_STMT_90.40_BRANCH_94.07_FUNC_96.54_LINES;TYPECHECK_PASS;LINT_PASS;BUILD_PASS;NPM_AUDIT_0_VULNERABILITIES;DIFF_CHECK_PASS
LOCAL_VALIDATION_AFTER_CLAIMED_ORPHAN_FIX=FULL_VITEST_5148_PASS_8_SKIPPED;FOCUSED_REAPER_EDGE_21_PASS;COVERAGE_93.11_STMT_90.40_BRANCH_94.07_FUNC_96.54_LINES;TYPECHECK_PASS;LINT_PASS;BUILD_PASS;PRETTIER_PASS;NPM_AUDIT_0_VULNERABILITIES;DIFF_CHECK_PASS;POSTGRES_INTEGRATION_NOT_RUN;CI_NOT_RUN
LOCAL_PATCH_UPDATE=0076 terminalizes expired CLAIMED with DISPATCH_OUTCOME_NOT_RECORDED_BY_DEADLINE and expired DISPATCH_ACCEPTED with WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE; claim RPC now rejects post-deadline claims and request_identity/scheduled_at date or slot mismatch; no retry or re-dispatch
CLAIM_DEADLINE_CONTRACT=matches Supabase Edge localDeadline 13:00:00/15:00:00/20:00:00 using an exclusive next-second DB boundary; current code still requires exact PostgreSQL integration validation
FINAL_PATCH_REVIEW=manual source review found no P0/P1; prior independent review found a P2 DB claim-deadline gap, now addressed locally; final exact diff has not received independent review
LOCAL_COVERAGE=STATEMENTS_93.11%;BRANCHES_90.40%;FUNCTIONS_94.07%;LINES_96.54%
LOCAL_POSTGRES_INTEGRATION_PREVIOUSLY_RECORDED=2_PASS (PostgreSQL 17.10, isolated local port 55439; before claim-deadline hardening; not evidence for current migration revision)
LOCAL_POSTGRES_INTEGRATION_THIS_TURN=NOT_RUN (DATABASE_URL absent; Docker/psql/pg_isready unavailable)
TEMP_POSTGRES_SERVER=STOPPED; disposable data directory retained after environment blocked recursive cleanup
DEPENDENCY_AUDIT=PASS_0_VULNERABILITIES
LOCAL_VALIDATION_AFTER_CLAIM_DEADLINE_HARDENING=FULL_VITEST_5149_PASS_8_SKIPPED;FOCUSED_REAPER_EDGE_22_PASS;TYPECHECK_PASS;LINT_PASS;BUILD_PASS;NPM_AUDIT_0_VULNERABILITIES;PRETTIER_TS_PASS;SQL_FORMATTER_UNAVAILABLE;DIFF_CHECK_PASS
LOCAL_VALIDATION_AFTER_FIRST_CI_FIX=FOCUSED_REAPER_EDGE_22_PASS;TYPECHECK_PASS;LINT_PASS;PRETTIER_TS_PASS;DIFF_CHECK_PASS
POSTGRES_INTEGRATION_CURRENT_CODE_HEAD=76082d7ae0ab8e4ab8036981de7bfe0e8399b66a;CI_RUN_47893833838_PASS;PG16_AND_PG17_PASS;PRECONTACT_SERVICE_ROLE_ACL_REASSERTED_AND_REPLAYED_TWICE
PATCH_CI_FIRST_RUN=47886561675_FAILED (profile jobs, PII and restore-compose passed; PostgreSQL integration exposed the search-path and test-baseline issues, both fixed in the next head)
PATCH_CI_SECOND_RUN=47887542455_FAILED (profile jobs, PII and restore-compose passed; PostgreSQL 16 and 17 exposed the same CI role-provisioning order issue)
PATCH_CI_THIRD_RUN=47891686563_FAILED (PG17 role/grant preflight passed; PG16 and 17 integration exposed an effective direct DML grant on the precontact suppression ledger)
PATCH_CI_FINAL_RUN=47893833838_PASS (all six applicable jobs succeeded on code HEAD 76082d7; multiarch skipped)
PATCH_CI=PASS_ON_CODE_HEAD_76082D7 (subsequent documentation-only state reconciliation; no PR opened because functional PR capacity remains full)

CURRENT_SEQUENCE_PROVIDER_CALLS=0
CURRENT_SEQUENCE_GMAIL_CALLS=0
CURRENT_SEQUENCE_REAL_EMAILS_SENT=0
WHATSAPP_AUTOMATION=false
DAILY6_AUTH=NOT_RECHECKED; last known expiry 2026-09-25T17:22:29Z
SCHEDULER_STATE=GitHub schedule disabled; Supabase scheduler state not rechecked in this sequence
HML_DEPLOY=NOT_RUN
SCHEDULER_PIN_UPDATE=NOT_RUN
REAL_OUTREACH=BLOCKED
DAILY6_READY=NOT_PROVEN
NEXT_GATE=independent security review and disposition of PRs 369 and 382; then free a functional PR slot and review HML-lineage migrations 0076-0077 against hosted schema/ACL; keep hosted migration/deploy/auth/send disabled until backup/restore, hosted ACL, scheduler pin, and runtime gates pass
```

## Historical snapshot — 2026-08-13

This file is the resume point after model capacity errors, disconnects, context compaction or agent handoff. Current external state always wins over this file; update this file after every completed gate.

## Repository

```text
PROJECT=Lead Finder Brasil
REPO=brunoferreirasalustiano/lead-finder-sem-site
HML_BRANCH=hml/render-supabase-plan-b
HML_SHA=131f1333a3f0595baad2f7903c1e85240f681f73
MAIN_SHA=8181c3e007ef8dee7117f81fc7f07ca16a05d002
LAST_MERGED_PR=268
PR262_HEAD=f8203dac4b25ca67755e1f76f5feec6620aac0dc
PR262_MERGE=d7c4181fa1a661cf9323e455642598fddcf96a27
PR263_HEAD=2313198cd465acb7fd47d27e67bc422de2c85f01
PR263_MERGE=56d9a468f67b6187988bf555d4606f79af94ade8
PR264_HEAD=b997bc5d9227549f5c9aecd0ecf2db3f71c3aee5
PR264_MERGE=f23bb6962c0435cd97c0f13ffdca5c6e40cf038e
PR265_HEAD=b9fca0b30383e863ac945feffe60f1e1d3e62b38
PR265_MERGE=894c136dba8e869d8a27433efd256f40d5062331
PR266_HEAD=9de93fc17b8a4d0b8c3e129d0f583d9d1bf93815
PR266_MERGE=6fa783adb2bf3a4a405a563ef20659a8dfaf4cd7
PR267_HEAD=20d0da8a6a211616387151047fd2c53424233942
PR267_MERGE=f65cc948bad0fbcdeaf0f5d4d355ea3f40792afd
PR268_HEAD=b404397425f43cdc190ae7d391ad697887bcd6d8
PR268_MERGE=131f1333a3f0595baad2f7903c1e85240f681f73
EXACT_SHA_CI_RUN=31662976816
EXACT_SHA_CI=PASS
PR266_EXACT_HEAD_CI_RUN=31660764607
PR266_EXACT_HEAD_CI=PASS
PR267_EXACT_HEAD_CI_RUN=31661750246
PR267_EXACT_HEAD_CI=PASS
PR268_EXACT_HEAD_CI_RUN=31662690454
PR268_EXACT_HEAD_CI=PASS
PR262_CI_RUN=31649854222
DEPLOYMENT_SMOKE_RUN=31649840784
POSTMERGE_DEPLOYMENT_SMOKE_RUN=31652985173
```

PR #260's normalization P1 was fixed by PR #262. PR #262 was merged only after its exact-head checks passed and exact merged-SHA CI run 31650521308 completed successfully. PR #264 is documentation-only; its merge SHA f23bb696 was revalidated by exact-SHA CI run 31652985214 and deployment smoke run 31652985173, both successful. PR #265 reconciled this file to HML merge SHA 894c136 and exact merged-SHA CI run 31659193151, which passed. PR #266 merged the recovery gate at 6fa783a; merged-SHA CI run 31661064775 passed. PR #267 reconciled this stop condition at merge SHA f65cc94; merged-SHA CI run 31662046244 passed. PR #268 finalized the state at merge SHA 131f133; merged-SHA CI run 31662976816 passed.

## Supabase HML

```text
PROJECT_ID=ondvzdvlwntrnieodifi
REGION=sa-east-1
POSTGRES=17.6
MIGRATION_0057=APPLIED_NATIVE_REGISTRY
MIGRATION_0058=APPLIED_NATIVE_REGISTRY
MIGRATION_0059=APPLIED_NATIVE_REGISTRY (20260812232902)
PUBLIC_SCHEMA_MIGRATION_HISTORY=HISTORICALLY_DIVERGENT_DO_NOT_FABRICATE
```

Hosted ACL facts for `lead_finder_api_runtime` remain least-privilege:

```text
DAILY6_BATCHES_SELECT=false
DAILY6_BATCHES_INSERT=false
COLLECTION_JOBS_SELECT=false
COLLECTION_JOBS_INSERT=false
ENQUEUE_COLLECTION_JOB_EXECUTE=true
ENQUEUE_FUNCTION_SECURITY_DEFINER=true
PUBLIC_EXECUTE=false
ANON_EXECUTE=false
AUTHENTICATED_EXECUTE=false
```

Discovery runtime role has been validated with TLS, RLS, narrow direct discovery-table access and no Daily-6 ledger access.

Migration 0059 was validated on HML with a reversible transaction covering uppercase NFC normalization, decomposed NFD normalization, replay idempotency and city-mismatch rejection. The transaction rolled back and synthetic_jobs_remaining=0, synthetic_batches_remaining=0. Direct table privileges remain false; RLS remains true.

## Render HML

```text
SERVICE=lead-finder-api-hml
SERVICE_ID=srv-d9fbpp6rnols73bko9f0
WORKSPACE=Bruno's workspace
WORKSPACE_ID=tea-d72o44oule4c73cut1l0
RENDER_LAST_LIVE_SHA=d7c4181fa1a661cf9323e455642598fddcf96a27
RENDER_ATTEMPTED_SHA=f65cc948bad0fbcdeaf0f5d4d355ea3f40792afd
RENDER_DEPLOY_ID=dep-d9uir57qj5pc73fn1m20
RENDER_STATUS=UPDATE_FAILED_STARTUP_INVALID_CONFIGURATION
RENDER_HEALTH=NOT RUN (deploy dep-d9uir57qj5pc73fn1m20 exited status 1 at 2026-08-13T02:36:54Z)
RENDER_READINESS=NOT RUN (startup emitted INVALID_CONFIGURATION; last prior 200 logged 2026-08-12T23:48Z)
```

Discovery-only hosted profile remains the intended state until canary authorization gates are satisfied.

## Discovery workflow history

Historical controlled discovery runs:

```text
RUN_1=31614291037  # failed: HML_DATABASE_URL absent
RUN_2=31615733632  # failed: HML_DATABASE_URL absent
RUN_3=31617067686  # failed: API runtime direct daily6_batches privilege boundary
RUN_4=31651324092  # exact SHA/secrets/readiness/auth/build/enqueue PASS; worker FAILED SOURCE_RATE_LIMITED
```

Runs 1-3 made no provider discovery calls. Run 4 reached the external enrichment provider but sent no email/WhatsApp.

`HML_DATABASE_URL` is present in the GitHub Environment `hml-discovery`.

Run 31651324092 was the single authorized dispatch. The collection job reached `FAILED` with `attempt_count=1` and `SOURCE_RATE_LIMITED` during enrichment. Hosted aggregate evidence since dispatch: 30 leads collected, 1 enriched, 0 verified evidence rows, 0 valid email contacts, 0 campaign outbox rows and 0 Daily-6 send-ledger rows. This is provider-unavailable/UNKNOWN evidence, never evidence of absence.

The failed request identity `2026-08-12|16|campinas-sp|daily6-v1` is terminal and remains untouched: `FAILED`, `attempt_count=1`, `error=SOURCE_RATE_LIMITED`. Recovery always creates a fresh request identity; it never requeues or edits this row.

## Fixed blockers

PR #259 fixed the direct-table least-privilege incompatibility by adding the narrow `lead_finder_internal.enqueue_collection_job(text,jsonb)` function.

PR #260 / migration 0058 closed the original nullable-JSON fail-open and most normalization drift by adding explicit null-safe authorization checks and an incremental function replacement.

## Resolved enqueue blocker — migration 0059

The historical migration 0058 defect affected uppercase accented cities such as `Águas de Lindóia`: its translation occurred before lowercasing, diverging from canonical TypeScript normalization.

Migration 0059 is now applied and the original P1 is resolved. Applied migrations 0057/0058 are byte-unchanged. The exact merged SHA CI, hosted ACL/RLS checks, reversible normalization/replay/negative transaction and Render live/readiness checks all passed.

## Current blocker — discovery provider rate limit

The single controlled discovery dispatch passed all preflight and enqueue checks, but its bounded worker failed closed with `SOURCE_RATE_LIMITED`. The enrichment provider returned no usable evidence; no send path was reached. The exact provider remains UNKNOWN until provider-specific telemetry from a fresh bounded run proves it; historical provider call counts are UNKNOWN and are not inferred from aggregate rows.

Recovery is executable and fail-closed:

1. recover the reviewed HML runtime configuration or obtain authorized configuration evidence; do not change secrets ad hoc;
2. revalidate health/readiness on the deployed merge SHA;
3. validate the provider health/usage probes;
4. dispatch exactly one fresh Campinas/SP identity after checking it does not already exist;
5. require complete PII-safe accounting and terminal `COMPLETED`; never requeue the failed identity.

Pacing evidence used by the bounded policy: Tavily search is paced at least 1 second between calls, with retry-after honored only up to the explicit 10-second discovery cap; CNPJ.ws public API is capped at 3 requests/minute. These limits are not reused for Gmail or commercial email.

## Immediate next gate

```text
NEXT_PHASE=B
NEXT_TASK=RECOVER_HML_INVALID_CONFIGURATION_THEN_HEALTH_PROBE_AND_ONE_FRESH_DISCOVERY
BASE_SHA=131f1333a3f0595baad2f7903c1e85240f681f73
DISCOVERY_E2E=FAIL_PROVIDER_RATE_LIMITED
ACCURACY=NOT_RUN_PROVIDER_UNKNOWN
AUTOMATED_COMPLIANCE=NOT_RUN
QUOTAS_AND_IDEMPOTENCY=NOT_RUN
REAL_OUTREACH_BLOCKED=true
PROJECT_BLOCKED=true
CURRENT_PROVIDER=UNKNOWN_UNTIL_PROOF
PROVIDER_CALL_COUNTS=UNKNOWN_UNTIL_FRESH_PII_SAFE_ACCOUNTING
RATE_LIMIT_PROVIDER_IDENTIFIABLE=NOT RUN
PROVIDER_CALL_ACCOUNTING=NOT RUN
PROVIDER_HEALTH_OR_USAGE_EVIDENCE=NOT RUN
FAILED_JOB_REQUEUE=false
STOP_CONDITION=RENDER_STARTUP_INVALID_CONFIGURATION_MISSING_AUTHORIZED_CONFIG
```

## Commercial/operation invariants

```text
ACTIVE_CITY=Campinas/SP
TARGET_DAILY_SENDS=6
MAX_PER_SLOT=2
SLOTS=09,13,16
TIMEZONE=America/Sao_Paulo
NO_CATCH_UP=true
NO_BACKFILL=true
QUALITY_OVER_QUANTITY=true
WHATSAPP_AUTOMATION=false
ZERO_TOUCH_PROSPECTING=true
HUMAN_HANDOFF_ONLY_ON_POSITIVE_REPLY=true
```

## Real-send counters at this state

```text
REAL_EMAIL_PROVIDER_CALLS_FROM_CURRENT_COMPLETION_SEQUENCE=0
REAL_EMAIL_SENT_FROM_CURRENT_COMPLETION_SEQUENCE=0
WHATSAPP_SENT=0
CANARY=NOT_RUN
DAILY_6_PILOT_ENABLED=false
DAILY6_SCHEDULER=DISABLED
REPLY_ROUTING=NOT_RUN
```

## Resume instruction

An autonomous coordinator resuming work must:

1. revalidate HML/Main/Render/Supabase/GitHub state;
2. update this file if facts changed;
3. keep the single-dispatch invariant; do not retry run 31651324092 or requeue its terminal job;
4. require provider-identifiable telemetry, complete PII-safe accounting and health/usage evidence before the one authorized fresh identity;
5. if HML startup is invalid, recover only through a reviewed configuration/deploy change and revalidate health/readiness;
6. never enable real outreach, Daily-6 or reply routing while any recovery or provider gate is not PASS.
