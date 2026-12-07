# Lead Finder Brasil — Current Autonomous State

Last reconciled: 2026-12-07T19:32:03Z.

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
