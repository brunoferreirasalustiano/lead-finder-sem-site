import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';

const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl) throw new Error('DATABASE_URL is required');

const database = new URL(databaseUrl);
const databaseHost = database.hostname.toLowerCase();
const databaseName = database.pathname.replace(/^\//u, '').toLowerCase();
const isPostgresUrl = database.protocol === 'postgres:' || database.protocol === 'postgresql:';
const ciDisposableDatabase =
  databaseName === 'leadfinder' &&
  process.env['GITHUB_ACTIONS'] === 'true' &&
  process.env['CI'] === 'true';
const localDisposableDatabase = databaseName === 'daily6_orphan_reaper_test';
if (
  !isPostgresUrl ||
  !['127.0.0.1', 'localhost', 'postgres', '::1', '[::1]'].includes(databaseHost) ||
  !(ciDisposableDatabase || localDisposableDatabase) ||
  process.env['DAILY6_ORPHAN_REAPER_TEST_DATABASE'] !== 'true'
) {
  throw new Error(
    'Only an explicitly designated disposable local or CI PostgreSQL database is allowed',
  );
}

// This ledger is append-only; the random test rows intentionally remain in the
// disposable database and must never be run against a reusable or hosted DB.

const migration = await readFile(
  new URL('../database/migrations/0076_daily6_unclaimed_dispatch_reaper.sql', import.meta.url),
  'utf8',
);
const primary = postgres(databaseUrl, { max: 1 });
const secondary = postgres(databaseUrl, { max: 1 });
const dayOffset = Number.parseInt(crypto.randomUUID().slice(0, 8), 16) % 6_000;
const expiredTestDay = Date.UTC(2000, 0, 1) + dayOffset * 86_400_000;
const futureTestDay = Date.UTC(2050, 0, 1) + dayOffset * 86_400_000;
type Slot = '09' | '13' | '16';
type DispatchStatus = 'CLAIMED' | 'DISPATCH_ACCEPTED' | 'DISPATCH_AMBIGUOUS' | 'WORKFLOW_CLAIMED';

function requestIdentity(dayIndex: number, slot: Slot, testDay = expiredTestDay) {
  const date = new Date(testDay + dayIndex * 86_400_000).toISOString().slice(0, 10);
  return `${date}|${slot}|campinas-sp|daily6-v1`;
}

async function insertDispatch(
  dayIndex: number,
  slot: Slot,
  status: DispatchStatus,
  testDay = expiredTestDay,
  scheduledAtDateOffset = 0,
  scheduledAtSlot: Slot = slot,
) {
  const nonce = crypto.randomUUID();
  const identity = requestIdentity(dayIndex, slot, testDay);
  const scheduledAtDate = new Date(testDay + (dayIndex + scheduledAtDateOffset) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await primary.unsafe(
    'INSERT INTO public.daily6_scheduler_dispatches ' +
      '(request_identity, correlation_id, dispatch_nonce, scheduled_at, status, github_http_status) ' +
      'VALUES ($1, $2::uuid, $3::uuid, ' +
      "(($4::date + ($5 || ':07')::time) AT TIME ZONE 'America/Sao_Paulo'), $6, $7)",
    [
      identity,
      crypto.randomUUID(),
      nonce,
      scheduledAtDate,
      scheduledAtSlot,
      status,
      status === 'DISPATCH_ACCEPTED' ? 204 : null,
    ],
  );
  return { identity, nonce };
}

async function statusFor(nonce: string) {
  const rows = (await primary.unsafe(
    'SELECT status, error_class FROM public.daily6_scheduler_dispatches ' +
      'WHERE dispatch_nonce = $1::uuid',
    [nonce],
  )) as unknown as { status: string; error_class: string | null }[];
  return rows[0];
}

async function reap() {
  const rows = (await primary.unsafe(
    'SELECT public.reap_daily6_unclaimed_dispatches() AS reaped_count',
  )) as unknown as { reaped_count: number }[];
  return rows[0]?.reaped_count;
}

async function claim(identity: string, nonce: string) {
  const rows = (await primary.unsafe(
    'SELECT lead_finder_internal.claim_daily6_scheduler_dispatch($1, $2::uuid) AS claimed',
    [identity, nonce],
  )) as unknown as { claimed: boolean }[];
  return rows[0]?.claimed;
}

async function expiredUnclaimedCount() {
  const rows = (await primary.unsafe(
    'SELECT count(*)::integer AS count ' +
      'FROM public.daily6_scheduler_dispatches ' +
      "WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED') " +
      "AND split_part(request_identity, '|', 2) IN ('09', '13', '16') " +
      "AND to_char(scheduled_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') = " +
      "split_part(request_identity, '|', 1) " +
      "AND to_char(scheduled_at AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI') = " +
      "split_part(request_identity, '|', 2) || ':07' " +
      "AND clock_timestamp() >= (((scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date " +
      "+ CASE split_part(request_identity, '|', 2) " +
      "WHEN '09' THEN TIME '13:10' WHEN '13' THEN TIME '15:10' " +
      "WHEN '16' THEN TIME '20:10' ELSE TIME '23:59:59.999999' END) " +
      "AT TIME ZONE 'America/Sao_Paulo')",
  )) as unknown as { count: number }[];
  return rows[0]?.count ?? 0;
}

try {
  await primary.unsafe(`
    DO $$
    DECLARE role_name text;
    BEGIN
      FOREACH role_name IN ARRAY ARRAY[
        'service_role',
        'lead_finder_discovery_runtime',
        'lead_finder_api_runtime',
        'anon',
        'authenticated'
      ] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
          EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
        END IF;
      END LOOP;
    END $$;
  `);

  // Re-applying the append-only migration must remain safe.
  await primary.unsafe(migration);
  await primary.unsafe(migration);

  const baselineExpiredUnclaimed = await expiredUnclaimedCount();
  const staleAccepted09 = await insertDispatch(0, '09', 'DISPATCH_ACCEPTED');
  const staleAccepted13 = await insertDispatch(1, '13', 'DISPATCH_ACCEPTED');
  const staleAccepted16 = await insertDispatch(2, '16', 'DISPATCH_ACCEPTED');
  const recentAccepted = await insertDispatch(3, '13', 'DISPATCH_ACCEPTED', futureTestDay);
  const staleClaimed = await insertDispatch(4, '16', 'CLAIMED');
  const recentClaimed = await insertDispatch(9, '09', 'CLAIMED', futureTestDay);
  const mismatchedScheduleDate = await insertDispatch(
    12,
    '09',
    'DISPATCH_ACCEPTED',
    futureTestDay,
    1,
  );
  const mismatchedScheduleTime = await insertDispatch(
    13,
    '09',
    'DISPATCH_ACCEPTED',
    futureTestDay,
    0,
    '13',
  );
  const mismatchedReaperScheduleDate = await insertDispatch(
    14,
    '09',
    'DISPATCH_ACCEPTED',
    expiredTestDay,
    1,
  );
  const mismatchedReaperScheduleTime = await insertDispatch(
    15,
    '09',
    'DISPATCH_ACCEPTED',
    expiredTestDay,
    0,
    '13',
  );
  const staleAmbiguous = await insertDispatch(5, '09', 'DISPATCH_AMBIGUOUS');
  const staleWorkflowClaimed = await insertDispatch(6, '13', 'WORKFLOW_CLAIMED');

  // Expired rows cannot transition to WORKFLOW_CLAIMED even before the
  // periodic reconciliation function terminalizes them.
  assert.equal(await claim(staleAccepted09.identity, staleAccepted09.nonce), false);
  assert.equal(await claim(staleClaimed.identity, staleClaimed.nonce), false);

  assert.equal(await reap(), baselineExpiredUnclaimed + 4);
  assert.deepEqual(await statusFor(staleAccepted09.nonce), {
    status: 'WORKFLOW_FAILED',
    error_class: 'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE',
  });
  assert.deepEqual(await statusFor(staleAccepted13.nonce), {
    status: 'WORKFLOW_FAILED',
    error_class: 'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE',
  });
  assert.deepEqual(await statusFor(staleAccepted16.nonce), {
    status: 'WORKFLOW_FAILED',
    error_class: 'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE',
  });
  assert.deepEqual(await statusFor(recentAccepted.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  assert.deepEqual(await statusFor(staleClaimed.nonce), {
    status: 'WORKFLOW_FAILED',
    error_class: 'DISPATCH_OUTCOME_NOT_RECORDED_BY_DEADLINE',
  });
  assert.deepEqual(await statusFor(recentClaimed.nonce), {
    status: 'CLAIMED',
    error_class: null,
  });
  assert.deepEqual(await statusFor(staleAmbiguous.nonce), {
    status: 'DISPATCH_AMBIGUOUS',
    error_class: null,
  });
  assert.deepEqual(await statusFor(staleWorkflowClaimed.nonce), {
    status: 'WORKFLOW_CLAIMED',
    error_class: null,
  });
  assert.deepEqual(await statusFor(mismatchedReaperScheduleDate.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  assert.deepEqual(await statusFor(mismatchedReaperScheduleTime.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  assert.equal(await reap(), 0);

  assert.equal(await claim(staleAccepted09.identity, staleAccepted09.nonce), false);
  assert.equal(await claim(staleClaimed.identity, staleClaimed.nonce), false);
  assert.equal(await claim(recentAccepted.identity, recentAccepted.nonce), true);
  assert.equal(await claim(recentAccepted.identity, recentAccepted.nonce), false);
  assert.deepEqual(await statusFor(recentAccepted.nonce), {
    status: 'WORKFLOW_CLAIMED',
    error_class: null,
  });
  assert.equal(await claim(recentClaimed.identity, recentClaimed.nonce), true);
  assert.equal(await claim(recentClaimed.identity, recentClaimed.nonce), false);
  assert.deepEqual(await statusFor(recentClaimed.nonce), {
    status: 'WORKFLOW_CLAIMED',
    error_class: null,
  });
  assert.equal(await claim(mismatchedScheduleDate.identity, mismatchedScheduleDate.nonce), false);
  assert.equal(await claim(mismatchedScheduleTime.identity, mismatchedScheduleTime.nonce), false);
  assert.deepEqual(await statusFor(mismatchedScheduleDate.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  assert.deepEqual(await statusFor(mismatchedScheduleTime.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });

  const secondaryPidRows = (await secondary.unsafe(
    'SELECT pg_backend_pid() AS pid',
  )) as unknown as {
    pid: number;
  }[];
  const secondaryPid = secondaryPidRows[0]?.pid;
  assert.ok(secondaryPid);

  const reaperLockBaseline = await expiredUnclaimedCount();
  const reaperLockDispatch = await insertDispatch(7, '16', 'DISPATCH_ACCEPTED');
  const reaperLockRace = await primary.begin(async (transaction) => {
    await transaction.unsafe(
      'SELECT dispatch_nonce FROM public.daily6_scheduler_dispatches ' +
        'WHERE dispatch_nonce = $1::uuid FOR UPDATE',
      [reaperLockDispatch.nonce],
    );
    const blockedReaper = secondary
      .unsafe('SELECT public.reap_daily6_unclaimed_dispatches() AS reaped_count')
      .then((rows) => rows as unknown as { reaped_count: number }[]);
    let observedLockWait = false;
    let lastActivity: { state: string | null; wait_event_type: string | null } | undefined;
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const activity = (await transaction.unsafe(
        'SELECT state, wait_event_type FROM pg_stat_activity WHERE pid = $1',
        [secondaryPid],
      )) as unknown as { state: string | null; wait_event_type: string | null }[];
      lastActivity = activity[0];
      if (activity[0]?.wait_event_type === 'Lock') {
        observedLockWait = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(
      observedLockWait,
      true,
      `reaper should wait on the expired row lock (state=${lastActivity?.state}, wait=${lastActivity?.wait_event_type})`,
    );
    return { blockedReaper };
  });
  const reaperLockRows = await reaperLockRace.blockedReaper;
  assert.equal(reaperLockRows[0]?.reaped_count, reaperLockBaseline + 1);
  assert.deepEqual(await statusFor(reaperLockDispatch.nonce), {
    status: 'WORKFLOW_FAILED',
    error_class: 'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE',
  });

  const privileges = (await primary.unsafe(
    'SELECT ' +
      'EXISTS (SELECT 1 FROM pg_proc procedure_record ' +
      'CROSS JOIN LATERAL aclexplode(coalesce(procedure_record.proacl, ' +
      "acldefault('f', procedure_record.proowner))) privilege " +
      'WHERE procedure_record.oid = ' +
      "'public.reap_daily6_unclaimed_dispatches()'::regprocedure " +
      "AND privilege.grantee = 0 AND privilege.privilege_type = 'EXECUTE') AS public_execute, " +
      "has_function_privilege('service_role', " +
      "'public.reap_daily6_unclaimed_dispatches()'::regprocedure, 'EXECUTE') " +
      'AS service_role_execute, ' +
      "EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_discovery_runtime') " +
      'AS runtime_exists, ' +
      "CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_discovery_runtime') " +
      "THEN has_function_privilege('lead_finder_discovery_runtime', " +
      "'public.reap_daily6_unclaimed_dispatches()'::regprocedure, 'EXECUTE') " +
      'ELSE false END AS runtime_execute, ' +
      "CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_discovery_runtime') " +
      "THEN has_table_privilege('lead_finder_discovery_runtime', " +
      "'public.daily6_scheduler_dispatches', 'SELECT') " +
      'ELSE false END AS runtime_table_select',
  )) as unknown as {
    public_execute: boolean;
    service_role_execute: boolean;
    runtime_exists: boolean;
    runtime_execute: boolean;
    runtime_table_select: boolean;
  }[];
  assert.equal(privileges[0]?.public_execute, false);
  assert.equal(privileges[0]?.service_role_execute, true);
  assert.equal(privileges[0]?.runtime_execute, false);
  assert.equal(privileges[0]?.runtime_table_select, false);

  const functionSecurity = (await primary.unsafe(
    'SELECT prosecdef AS security_definer, ' +
      "array_to_string(proconfig, ',') AS function_config " +
      'FROM pg_proc WHERE oid = ' +
      "'public.reap_daily6_unclaimed_dispatches()'::regprocedure",
  )) as unknown as { security_definer: boolean; function_config: string }[];
  assert.equal(functionSecurity[0]?.security_definer, true);
  assert.ok(functionSecurity[0]?.function_config.includes('search_path=pg_catalog'));

  const apiPrivileges = (await primary.unsafe(
    "SELECT has_schema_privilege('service_role', 'public', 'USAGE') AS service_schema_usage, " +
      "has_function_privilege('lead_finder_api_runtime', " +
      "'public.reap_daily6_unclaimed_dispatches()'::regprocedure, 'EXECUTE') " +
      'AS api_execute, ' +
      "has_table_privilege('lead_finder_api_runtime', " +
      "'public.daily6_scheduler_dispatches', 'SELECT') AS api_table_select, " +
      "has_function_privilege('anon', " +
      "'public.reap_daily6_unclaimed_dispatches()'::regprocedure, 'EXECUTE') " +
      'AS anon_execute, ' +
      "has_table_privilege('anon', 'public.daily6_scheduler_dispatches', 'SELECT') AS anon_select, " +
      "has_function_privilege('authenticated', " +
      "'public.reap_daily6_unclaimed_dispatches()'::regprocedure, 'EXECUTE') " +
      'AS authenticated_execute, ' +
      "has_table_privilege('authenticated', " +
      "'public.daily6_scheduler_dispatches', 'SELECT') AS authenticated_select",
  )) as unknown as {
    service_schema_usage: boolean;
    api_execute: boolean;
    api_table_select: boolean;
    anon_execute: boolean;
    anon_select: boolean;
    authenticated_execute: boolean;
    authenticated_select: boolean;
  }[];
  assert.deepEqual(apiPrivileges[0], {
    service_schema_usage: true,
    api_execute: false,
    api_table_select: false,
    anon_execute: false,
    anon_select: false,
    authenticated_execute: false,
    authenticated_select: false,
  });

  const reaperIndex = (await primary.unsafe(
    'SELECT index_record.indisvalid AS valid, pg_get_expr(index_record.indpred, index_record.indrelid) ' +
      'AS predicate FROM pg_index index_record ' +
      'JOIN pg_class index_relation ON index_relation.oid = index_record.indexrelid ' +
      'WHERE index_relation.relname = ' +
      "'daily6_scheduler_dispatches_unclaimed_scheduled_at_idx'",
  )) as unknown as { valid: boolean; predicate: string }[];
  assert.deepEqual(reaperIndex[0], {
    valid: true,
    predicate: "(status = ANY (ARRAY['CLAIMED'::text, 'DISPATCH_ACCEPTED'::text]))",
  });

  console.log('daily6-scheduler-orphan-reaper.integration PASS');
} finally {
  await Promise.all([primary.end(), secondary.end()]);
}
