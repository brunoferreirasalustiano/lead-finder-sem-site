import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';
import { prepareMigrationSqlForRunner } from './migration-sql.js';
type Sql = ReturnType<typeof postgres>;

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
  process.env['DAILY6_SCHEDULER_INTEGRATION_TEST_DATABASE'] !== 'true'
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
const globalFenceMigration = await readFile(
  new URL('../database/migrations/0078_daily6_global_execution_fence.sql', import.meta.url),
  'utf8',
);
const claimWindowMigration = await readFile(
  new URL('../database/migrations/0079_daily6_claim_lower_time_bound.sql', import.meta.url),
  'utf8',
);
const reservationWindowMigration = await readFile(
  new URL('../database/migrations/0080_daily6_reservation_time_bound.sql', import.meta.url),
  'utf8',
);
const globalFenceMigrationForRunner = prepareMigrationSqlForRunner(globalFenceMigration);
const primary = postgres(databaseUrl, { max: 1 });
const secondary = postgres(databaseUrl, { max: 1 });
const dayOffset = Number.parseInt(crypto.randomUUID().slice(0, 8), 16) % 6_000;
const expiredTestDay = Date.UTC(2000, 0, 1) + dayOffset * 86_400_000;
const futureTestDay = Date.UTC(2050, 0, 1) + dayOffset * 86_400_000;
let reservationWindowHelperOverridden = false;
let reservationWindowTestSequence: string | undefined;
type Slot = '09' | '13' | '16';
type DispatchStatus =
  | 'CLAIMED'
  | 'DISPATCH_ACCEPTED'
  | 'DISPATCH_REJECTED'
  | 'DISPATCH_AMBIGUOUS'
  | 'WORKFLOW_CLAIMED'
  | 'WORKFLOW_SUCCEEDED'
  | 'WORKFLOW_FAILED';

function requestIdentity(dayIndex: number, slot: Slot, testDay = expiredTestDay) {
  const date = new Date(testDay + dayIndex * 86_400_000).toISOString().slice(0, 10);
  return `${date}|${slot}|campinas-sp|daily6-v1`;
}

async function reserve(sql: Sql, dayIndex: number, slot: Slot, testDay = futureTestDay) {
  const identity = requestIdentity(dayIndex, slot, testDay);
  const day = new Date(testDay + dayIndex * 86_400_000).toISOString().slice(0, 10);
  const nonce = crypto.randomUUID();
  const rows = (await sql<{ reservation_status: string }[]>`
    SELECT reservation_status
    FROM public.reserve_daily6_scheduler_dispatch(
      ${identity},
      ${crypto.randomUUID()}::uuid,
      ${nonce}::uuid,
      (${day}::date + ${`${slot}:07:00`}::time) AT TIME ZONE 'America/Sao_Paulo'
    )
  `) as { reservation_status: string }[];
  return { identity, nonce, status: rows[0]?.reservation_status };
}

async function reserveAsServiceRole(dayIndex: number, slot: Slot, testDay = futureTestDay) {
  return primary.begin(async (transaction) => {
    await transaction.unsafe('SET LOCAL ROLE service_role');
    const identity = requestIdentity(dayIndex, slot, testDay);
    const day = new Date(testDay + dayIndex * 86_400_000).toISOString().slice(0, 10);
    const nonce = crypto.randomUUID();
    const rows = (await transaction<{ reservation_status: string }[]>`
      SELECT reservation_status
      FROM public.reserve_daily6_scheduler_dispatch(
        ${identity},
        ${crypto.randomUUID()}::uuid,
        ${nonce}::uuid,
        (${day}::date + ${`${slot}:07:00`}::time) AT TIME ZONE 'America/Sao_Paulo'
      )
    `) as { reservation_status: string }[];
    return { identity, nonce, status: rows[0]?.reservation_status };
  });
}

async function rowCountForIdentity(identity: string) {
  const rows = await primary<{ count: number }[]>`
    SELECT count(*)::integer AS count
    FROM public.daily6_scheduler_dispatches
    WHERE request_identity = ${identity}
  `;
  return rows[0]?.count ?? 0;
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

async function activeFenceCount() {
  const rows = (await primary.unsafe(
    'SELECT count(*)::integer AS count FROM public.daily6_scheduler_dispatches ' +
      "WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED', 'DISPATCH_AMBIGUOUS', 'WORKFLOW_CLAIMED')",
  )) as unknown as { count: number }[];
  return rows[0]?.count ?? 0;
}

async function reap() {
  const rows = (await primary.unsafe(
    'SELECT public.reap_daily6_unclaimed_dispatches() AS reaped_count',
  )) as unknown as { reaped_count: number }[];
  return rows[0]?.reaped_count;
}

async function reapAsServiceRole() {
  return primary.begin(async (transaction) => {
    await transaction.unsafe('SET LOCAL ROLE service_role');
    const rows = (await transaction.unsafe(
      'SELECT public.reap_daily6_unclaimed_dispatches() AS reaped_count',
    )) as unknown as { reaped_count: number }[];
    return rows[0]?.reaped_count;
  });
}

async function claim(identity: string, nonce: string) {
  const rows = (await primary.unsafe(
    'SELECT lead_finder_internal.claim_daily6_scheduler_dispatch($1, $2::uuid) AS claimed',
    [identity, nonce],
  )) as unknown as { claimed: boolean }[];
  return rows[0]?.claimed;
}

async function claimWindowOpen(slot: string, scheduledAt: string | null, now: string | null) {
  const rows = await primary<{ open: boolean }[]>`
    SELECT lead_finder_internal.daily6_scheduler_claim_window_open(
      ${slot},
      ${scheduledAt}::timestamptz,
      ${now}::timestamptz
    ) AS open
  `;
  return rows[0]?.open ?? false;
}

async function finalize(nonce: string, status: 'WORKFLOW_SUCCEEDED' | 'WORKFLOW_FAILED') {
  const rows = (await primary.unsafe(
    'SELECT lead_finder_internal.finalize_daily6_scheduler_dispatch($1::uuid, $2) AS finalized',
    [nonce, status],
  )) as unknown as { finalized: boolean }[];
  return rows[0]?.finalized;
}

async function finalizeAsDiscoveryRuntime(nonce: string) {
  return primary.begin(async (transaction) => {
    await transaction.unsafe('SET LOCAL ROLE lead_finder_discovery_runtime');
    const rows = (await transaction.unsafe(
      'SELECT lead_finder_internal.finalize_daily6_scheduler_dispatch($1::uuid, $2) AS finalized',
      [nonce, 'WORKFLOW_FAILED'],
    )) as unknown as { finalized: boolean }[];
    return rows[0]?.finalized;
  });
}

async function updateStatusAsServiceRole(nonce: string, status: DispatchStatus) {
  try {
    await primary.begin(async (transaction) => {
      await transaction.unsafe('SET LOCAL ROLE service_role');
      await transaction.unsafe(
        'UPDATE public.daily6_scheduler_dispatches SET status = $1 ' +
          'WHERE dispatch_nonce = $2::uuid',
        [status, nonce],
      );
    });
    return { code: null, message: 'DIRECT_UPDATE_ALLOWED' };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return {
      code: (error as Error & { code?: string }).code ?? null,
      message: error.message,
    };
  }
}

async function updateIdentityAsServiceRole(nonce: string) {
  try {
    await primary.begin(async (transaction) => {
      await transaction.unsafe('SET LOCAL ROLE service_role');
      await transaction.unsafe(
        'UPDATE public.daily6_scheduler_dispatches ' +
          "SET request_identity = request_identity || '|tampered' " +
          'WHERE dispatch_nonce = $1::uuid',
        [nonce],
      );
    });
    return { code: null, message: 'IDENTITY_UPDATE_ALLOWED' };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return {
      code: (error as Error & { code?: string }).code ?? null,
      message: error.message,
    };
  }
}

async function deleteAsServiceRole(nonce: string) {
  try {
    await primary.begin(async (transaction) => {
      await transaction.unsafe('SET LOCAL ROLE service_role');
      await transaction.unsafe(
        'DELETE FROM public.daily6_scheduler_dispatches WHERE dispatch_nonce = $1::uuid',
        [nonce],
      );
    });
    return { code: null, message: 'DIRECT_DELETE_ALLOWED' };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return {
      code: (error as Error & { code?: string }).code ?? null,
      message: error.message,
    };
  }
}

async function updateRejectedMetadataAsServiceRole(nonce: string) {
  try {
    await primary.begin(async (transaction) => {
      await transaction.unsafe('SET LOCAL ROLE service_role');
      await transaction.unsafe(
        'UPDATE public.daily6_scheduler_dispatches ' +
          "SET status = 'DISPATCH_REJECTED', github_http_status = 503, " +
          "error_class = 'LEDGER_UPDATE_FAILED' WHERE dispatch_nonce = $1::uuid",
        [nonce],
      );
    });
    return { code: null, message: 'TERMINAL_METADATA_UPDATE_ALLOWED' };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return {
      code: (error as Error & { code?: string }).code ?? null,
      message: error.message,
    };
  }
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
  // These append-only scheduler rows are test fixtures; this script is guarded
  // to an explicitly disposable database before any connection is opened.
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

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

  // Re-applying the older reaper migration must remain safe.
  await primary.unsafe(migration);
  await primary.unsafe(migration);

  // Re-apply the global fence last because it extends the reaper's error-class
  // CHECK. This also exercises its ACL and idempotence on the disposable DB.
  await primary.unsafe(globalFenceMigration);
  await primary.unsafe(globalFenceMigration);

  const atomicityMarker = `daily6_fence_rollback_${crypto.randomUUID().replaceAll('-', '')}`;
  const atomicitySentinel = 'ROLLBACK_GLOBAL_FENCE_MIGRATION';
  try {
    await primary.begin(async (transaction) => {
      await transaction.unsafe('DROP INDEX public.daily6_scheduler_dispatches_global_active_uidx');
      await transaction.unsafe(globalFenceMigrationForRunner);
      await transaction.unsafe(`CREATE TABLE public.${atomicityMarker} (id integer)`);
      throw new Error(atomicitySentinel);
    });
  } catch (error) {
    assert.equal(error instanceof Error ? error.message : '', atomicitySentinel);
  }
  const atomicityState = await primary<
    { global_index_valid: boolean; marker_exists: boolean; active_count: number }[]
  >`
    SELECT
      EXISTS (
        SELECT 1
        FROM pg_index index_record
        JOIN pg_class index_relation ON index_relation.oid = index_record.indexrelid
        WHERE index_relation.relname = 'daily6_scheduler_dispatches_global_active_uidx'
          AND index_record.indisvalid
      ) AS global_index_valid,
      to_regclass(${`public.${atomicityMarker}`}) IS NOT NULL AS marker_exists,
      (
        SELECT count(*)::integer
        FROM public.daily6_scheduler_dispatches
        WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED', 'DISPATCH_AMBIGUOUS', 'WORKFLOW_CLAIMED')
      ) AS active_count
  `;
  assert.deepEqual(atomicityState[0], {
    global_index_valid: true,
    marker_exists: false,
    active_count: 0,
  });

  const preexistingActiveFixtures = [
    { dayIndex: 32, slot: '09' as const, status: 'DISPATCH_AMBIGUOUS' as const },
    { dayIndex: 33, slot: '13' as const, status: 'WORKFLOW_CLAIMED' as const },
  ];
  await primary.begin(async (transaction) => {
    await transaction.unsafe('DROP INDEX public.daily6_scheduler_dispatches_global_active_uidx');
    for (const fixture of preexistingActiveFixtures) {
      const fixtureDay = new Date(futureTestDay + fixture.dayIndex * 86_400_000)
        .toISOString()
        .slice(0, 10);
      await transaction`
        INSERT INTO public.daily6_scheduler_dispatches
          (request_identity, correlation_id, dispatch_nonce, scheduled_at, status)
        VALUES (
          ${requestIdentity(fixture.dayIndex, fixture.slot, futureTestDay)},
          ${crypto.randomUUID()}::uuid,
          ${crypto.randomUUID()}::uuid,
          (${fixtureDay}::date + ${`${fixture.slot}:07:00`}::time)
            AT TIME ZONE 'America/Sao_Paulo',
          ${fixture.status}
        )
      `;
    }
  });

  let preexistingConflict: unknown;
  try {
    await primary.begin(async (transaction) => {
      await transaction.unsafe(globalFenceMigrationForRunner);
    });
  } catch (error) {
    preexistingConflict = error;
  }
  assert.ok(preexistingConflict instanceof Error);
  assert.match(preexistingConflict.message, /DAILY6_GLOBAL_EXECUTION_FENCE_PREEXISTING_CONFLICT/u);
  const failedMigrationState = await primary<
    { active_count: number; global_index_exists: boolean }[]
  >`
    SELECT
      (
        SELECT count(*)::integer
        FROM public.daily6_scheduler_dispatches
        WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED', 'DISPATCH_AMBIGUOUS', 'WORKFLOW_CLAIMED')
      ) AS active_count,
      to_regclass('public.daily6_scheduler_dispatches_global_active_uidx') IS NOT NULL
        AS global_index_exists
  `;
  assert.deepEqual(failedMigrationState[0], { active_count: 2, global_index_exists: false });

  // The failed migration preserves both unresolved rows. Clear only these
  // guarded disposable fixtures, then restore the migration before more cases.
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;
  await primary.unsafe(globalFenceMigration);

  assert.equal(await activeFenceCount(), 0, 'test database must start without an active fence');
  const concurrentReservations = await Promise.all([
    reserve(primary, 30, '09'),
    reserve(secondary, 31, '13'),
  ]);
  assert.deepEqual(concurrentReservations.map((row) => row.status).sort(), [
    'CLAIMED',
    'GLOBAL_EXECUTION_FENCE_BUSY',
  ]);
  assert.equal(await activeFenceCount(), 1);
  const busyReservation = concurrentReservations.find(
    (row) => row.status === 'GLOBAL_EXECUTION_FENCE_BUSY',
  );
  const activeReservation = concurrentReservations.find((row) => row.status === 'CLAIMED');
  assert.ok(busyReservation);
  assert.ok(activeReservation);
  assert.deepEqual(await statusFor(busyReservation.nonce), {
    status: 'DISPATCH_REJECTED',
    error_class: 'GLOBAL_EXECUTION_FENCE_BUSY',
  });
  assert.equal(await finalize(activeReservation.nonce, 'WORKFLOW_FAILED'), true);
  assert.equal(await activeFenceCount(), 0);
  assert.equal(
    (await reserve(primary, 30, '09')).status,
    'IDENTITY_ALREADY_EXISTS',
    'same slot identity must remain non-reusable after terminalization',
  );
  assert.equal(
    (await reserve(primary, 31, '13')).status,
    'IDENTITY_ALREADY_EXISTS',
    'a durably rejected identity must remain rejected when retried with a fresh nonce',
  );

  const baselineExpiredUnclaimed = await expiredUnclaimedCount();
  assert.equal(baselineExpiredUnclaimed, 0, 'test database must start without an active fence');
  for (const [dayIndex, slot] of [
    [0, '09'],
    [1, '13'],
    [2, '16'],
  ] as const) {
    const staleAccepted = await insertDispatch(dayIndex, slot, 'DISPATCH_ACCEPTED');
    assert.equal(await claim(staleAccepted.identity, staleAccepted.nonce), false);
    assert.equal(
      await reapAsServiceRole(),
      baselineExpiredUnclaimed + 1,
      'the granted service-role reaper must terminalize through its SECURITY DEFINER owner',
    );
    assert.deepEqual(await statusFor(staleAccepted.nonce), {
      status: 'WORKFLOW_FAILED',
      error_class: 'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE',
    });
  }

  const staleClaimed = await insertDispatch(4, '16', 'CLAIMED');
  assert.equal(await claim(staleClaimed.identity, staleClaimed.nonce), false);
  assert.equal(await reap(), baselineExpiredUnclaimed + 1);
  assert.deepEqual(await statusFor(staleClaimed.nonce), {
    status: 'WORKFLOW_FAILED',
    error_class: 'DISPATCH_OUTCOME_NOT_RECORDED_BY_DEADLINE',
  });

  for (const [dayIndex, scheduleDateOffset, scheduleSlot] of [
    [12, 1, '09'],
    [13, 0, '13'],
  ] as const) {
    const mismatch = await insertDispatch(
      dayIndex,
      '09',
      'DISPATCH_ACCEPTED',
      futureTestDay,
      scheduleDateOffset,
      scheduleSlot,
    );
    assert.equal(await claim(mismatch.identity, mismatch.nonce), false);
    assert.deepEqual(await statusFor(mismatch.nonce), {
      status: 'DISPATCH_ACCEPTED',
      error_class: null,
    });
    assert.equal(await finalize(mismatch.nonce, 'WORKFLOW_FAILED'), true);
  }

  for (const [dayIndex, scheduleDateOffset, scheduleSlot] of [
    [14, 1, '09'],
    [15, 0, '13'],
  ] as const) {
    const mismatch = await insertDispatch(
      dayIndex,
      '09',
      'DISPATCH_ACCEPTED',
      expiredTestDay,
      scheduleDateOffset,
      scheduleSlot,
    );
    assert.equal(await reap(), baselineExpiredUnclaimed);
    assert.deepEqual(await statusFor(mismatch.nonce), {
      status: 'DISPATCH_ACCEPTED',
      error_class: null,
    });
    assert.equal(await finalize(mismatch.nonce, 'WORKFLOW_FAILED'), true);
  }

  // An ambiguous dispatch is never reaped by age. Roll back the synthetic
  // fixture after proving both the reaper and new reservations fail closed.
  const rollbackSentinel = 'ROLLBACK_GLOBAL_FENCE_FIXTURE';
  try {
    await primary.begin(async (transaction) => {
      const ambiguousIdentity = requestIdentity(16, '09');
      const ambiguousNonce = crypto.randomUUID();
      const blockedIdentity = requestIdentity(17, '13', expiredTestDay);
      const ambiguousDate = new Date(expiredTestDay + 16 * 86_400_000).toISOString().slice(0, 10);
      const blockedDate = new Date(expiredTestDay + 17 * 86_400_000).toISOString().slice(0, 10);
      await transaction`
        INSERT INTO public.daily6_scheduler_dispatches
          (request_identity, correlation_id, dispatch_nonce, scheduled_at, status)
        VALUES
          (${ambiguousIdentity}, ${crypto.randomUUID()}::uuid, ${ambiguousNonce}::uuid,
           ((${ambiguousDate}::date + TIME '09:07')
             AT TIME ZONE 'America/Sao_Paulo'), 'DISPATCH_AMBIGUOUS')
      `;
      const ambiguousReaper = await transaction<{ reaped_count: number }[]>`
        SELECT public.reap_daily6_unclaimed_dispatches() AS reaped_count
      `;
      assert.equal(ambiguousReaper[0]?.reaped_count, baselineExpiredUnclaimed);
      const blocked = await transaction<{ reservation_status: string }[]>`
        SELECT reservation_status
        FROM public.reserve_daily6_scheduler_dispatch(
          ${blockedIdentity},
          ${crypto.randomUUID()}::uuid,
          ${crypto.randomUUID()}::uuid,
          ((${blockedDate}::date + TIME '13:07') AT TIME ZONE 'America/Sao_Paulo')
        )
      `;
      assert.equal(blocked[0]?.reservation_status, 'GLOBAL_EXECUTION_FENCE_BUSY');
      const activeCount = await transaction<{ count: number }[]>`
        SELECT count(*)::integer AS count
        FROM public.daily6_scheduler_dispatches
        WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED', 'DISPATCH_AMBIGUOUS', 'WORKFLOW_CLAIMED')
      `;
      assert.equal(activeCount[0]?.count, 1);
      throw new Error(rollbackSentinel);
    });
  } catch (error) {
    assert.equal(error instanceof Error ? error.message : '', rollbackSentinel);
  }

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

  const reservationAcl = await primary<
    {
      public_execute: boolean;
      service_role_execute: boolean;
      anon_execute: boolean;
      authenticated_execute: boolean;
      api_runtime_execute: boolean;
      discovery_runtime_execute: boolean;
      api_runtime_table_select: boolean;
      discovery_runtime_table_select: boolean;
      reservation_owner_public_usage: boolean;
      reservation_owner_select: boolean;
      reservation_owner_insert: boolean;
      reservation_owner_bypasses_rls: boolean;
      finalizer_owner_public_usage: boolean;
      finalizer_owner_status_update: boolean;
      finalizer_owner_bypasses_rls: boolean;
      finalizer_discovery_execute: boolean;
      finalizer_service_role_execute: boolean;
      finalizer_anon_execute: boolean;
      finalizer_authenticated_execute: boolean;
      finalizer_api_runtime_execute: boolean;
      security_definer: boolean;
      function_config: string | null;
    }[]
  >`
    SELECT
      EXISTS (
        SELECT 1
        FROM pg_proc procedure_record
        CROSS JOIN LATERAL aclexplode(
          coalesce(procedure_record.proacl, acldefault('f', procedure_record.proowner))
        ) privilege
        WHERE procedure_record.oid =
          'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)'::regprocedure
          AND privilege.grantee = 0
          AND privilege.privilege_type = 'EXECUTE'
      ) AS public_execute,
      has_function_privilege(
        'service_role',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)'::regprocedure,
        'EXECUTE'
      ) AS service_role_execute,
      has_function_privilege(
        'anon',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)'::regprocedure,
        'EXECUTE'
      ) AS anon_execute,
      has_function_privilege(
        'authenticated',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)'::regprocedure,
        'EXECUTE'
      ) AS authenticated_execute,
      has_function_privilege(
        'lead_finder_api_runtime',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)'::regprocedure,
        'EXECUTE'
      ) AS api_runtime_execute,
      has_function_privilege(
        'lead_finder_discovery_runtime',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)'::regprocedure,
        'EXECUTE'
      ) AS discovery_runtime_execute,
      has_table_privilege(
        'lead_finder_api_runtime',
        'public.daily6_scheduler_dispatches',
        'SELECT'
      ) AS api_runtime_table_select,
      has_table_privilege(
        'lead_finder_discovery_runtime',
        'public.daily6_scheduler_dispatches',
        'SELECT'
      ) AS discovery_runtime_table_select,
      has_schema_privilege(procedure_record.proowner, 'public', 'USAGE')
        AS reservation_owner_public_usage,
      has_table_privilege(
        procedure_record.proowner,
        'public.daily6_scheduler_dispatches',
        'SELECT'
      ) AS reservation_owner_select,
      has_table_privilege(
        procedure_record.proowner,
        'public.daily6_scheduler_dispatches',
        'INSERT'
      ) AS reservation_owner_insert,
      EXISTS (
        SELECT 1 FROM pg_roles owner_role
        WHERE owner_role.oid = procedure_record.proowner
          AND (owner_role.rolsuper OR owner_role.rolbypassrls)
      ) AS reservation_owner_bypasses_rls,
      has_schema_privilege(finalizer_procedure.proowner, 'public', 'USAGE')
        AS finalizer_owner_public_usage,
      has_column_privilege(
        finalizer_procedure.proowner,
        'public.daily6_scheduler_dispatches',
        'status',
        'UPDATE'
      ) AS finalizer_owner_status_update,
      EXISTS (
        SELECT 1 FROM pg_roles owner_role
        WHERE owner_role.oid = finalizer_procedure.proowner
          AND (owner_role.rolsuper OR owner_role.rolbypassrls)
      ) AS finalizer_owner_bypasses_rls,
      has_function_privilege(
        'lead_finder_discovery_runtime',
        'lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid,text)'::regprocedure,
        'EXECUTE'
      ) AS finalizer_discovery_execute,
      has_function_privilege(
        'service_role',
        'lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid,text)'::regprocedure,
        'EXECUTE'
      ) AS finalizer_service_role_execute,
      has_function_privilege(
        'anon',
        'lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid,text)'::regprocedure,
        'EXECUTE'
      ) AS finalizer_anon_execute,
      has_function_privilege(
        'authenticated',
        'lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid,text)'::regprocedure,
        'EXECUTE'
      ) AS finalizer_authenticated_execute,
      has_function_privilege(
        'lead_finder_api_runtime',
        'lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid,text)'::regprocedure,
        'EXECUTE'
      ) AS finalizer_api_runtime_execute,
      procedure_record.prosecdef AS security_definer,
      array_to_string(procedure_record.proconfig, ',') AS function_config,
      finalizer_procedure.prosecdef AS finalizer_security_definer,
      array_to_string(finalizer_procedure.proconfig, ',') AS finalizer_function_config
    FROM pg_proc procedure_record
    CROSS JOIN pg_proc finalizer_procedure
    WHERE procedure_record.oid =
      'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)'::regprocedure
      AND finalizer_procedure.oid =
        'lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid,text)'::regprocedure
  `;
  assert.deepEqual(reservationAcl[0], {
    public_execute: false,
    service_role_execute: true,
    anon_execute: false,
    authenticated_execute: false,
    api_runtime_execute: false,
    discovery_runtime_execute: false,
    api_runtime_table_select: false,
    discovery_runtime_table_select: false,
    reservation_owner_public_usage: true,
    reservation_owner_select: true,
    reservation_owner_insert: true,
    reservation_owner_bypasses_rls: true,
    finalizer_owner_public_usage: true,
    finalizer_owner_status_update: true,
    finalizer_owner_bypasses_rls: true,
    finalizer_discovery_execute: true,
    finalizer_service_role_execute: false,
    finalizer_anon_execute: false,
    finalizer_authenticated_execute: false,
    finalizer_api_runtime_execute: false,
    security_definer: true,
    function_config: 'search_path=pg_catalog',
    finalizer_security_definer: true,
    finalizer_function_config: 'search_path=pg_catalog',
  });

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

  const globalDmlPrivileges = (await primary.unsafe(
    'SELECT ' +
      "has_table_privilege('service_role', 'public.daily6_scheduler_dispatches', 'SELECT') " +
      'AS service_role_select, ' +
      "has_table_privilege('service_role', 'public.daily6_scheduler_dispatches', 'INSERT') " +
      'AS service_role_insert, ' +
      "has_table_privilege('service_role', 'public.daily6_scheduler_dispatches', 'DELETE') " +
      'AS service_role_delete, ' +
      "has_table_privilege('service_role', 'public.daily6_scheduler_dispatches', 'TRUNCATE') " +
      'AS service_role_truncate, ' +
      "has_table_privilege('service_role', 'public.daily6_scheduler_dispatches', 'UPDATE') " +
      'AS service_role_table_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'status', 'UPDATE') " +
      'AS service_role_status_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'github_http_status', 'UPDATE') " +
      'AS service_role_http_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'error_class', 'UPDATE') " +
      'AS service_role_error_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'id', 'UPDATE') " +
      'AS service_role_id_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'updated_at', 'UPDATE') " +
      'AS service_role_updated_at_update, ' +
      "has_any_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'INSERT') " +
      'AS service_role_any_column_insert, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'request_identity', 'UPDATE') " +
      'AS service_role_identity_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'correlation_id', 'UPDATE') " +
      'AS service_role_correlation_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'dispatch_nonce', 'UPDATE') " +
      'AS service_role_nonce_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'scheduled_at', 'UPDATE') " +
      'AS service_role_scheduled_at_update, ' +
      "has_column_privilege('service_role', 'public.daily6_scheduler_dispatches', 'claimed_at', 'UPDATE') " +
      'AS service_role_claimed_at_update, ' +
      "has_table_privilege('lead_finder_api_runtime', 'public.daily6_scheduler_dispatches', 'INSERT') " +
      'AS api_insert, ' +
      "has_table_privilege('lead_finder_api_runtime', 'public.daily6_scheduler_dispatches', 'UPDATE') " +
      'AS api_update, ' +
      "has_table_privilege('lead_finder_api_runtime', 'public.daily6_scheduler_dispatches', 'DELETE') " +
      'AS api_delete, ' +
      "has_table_privilege('lead_finder_api_runtime', 'public.daily6_scheduler_dispatches', 'TRUNCATE') " +
      'AS api_truncate, ' +
      "has_any_column_privilege('lead_finder_api_runtime', 'public.daily6_scheduler_dispatches', 'INSERT') " +
      'AS api_any_column_insert, ' +
      "has_any_column_privilege('lead_finder_api_runtime', 'public.daily6_scheduler_dispatches', 'UPDATE') " +
      'AS api_any_column_update, ' +
      "has_table_privilege('lead_finder_discovery_runtime', 'public.daily6_scheduler_dispatches', 'INSERT') " +
      'AS discovery_insert, ' +
      "has_table_privilege('lead_finder_discovery_runtime', 'public.daily6_scheduler_dispatches', 'UPDATE') " +
      'AS discovery_update, ' +
      "has_table_privilege('lead_finder_discovery_runtime', 'public.daily6_scheduler_dispatches', 'DELETE') " +
      'AS discovery_delete, ' +
      "has_table_privilege('lead_finder_discovery_runtime', 'public.daily6_scheduler_dispatches', 'TRUNCATE') " +
      'AS discovery_truncate, ' +
      "has_any_column_privilege('lead_finder_discovery_runtime', 'public.daily6_scheduler_dispatches', 'INSERT') " +
      'AS discovery_any_column_insert, ' +
      "has_any_column_privilege('lead_finder_discovery_runtime', 'public.daily6_scheduler_dispatches', 'UPDATE') " +
      'AS discovery_any_column_update',
  )) as unknown as {
    service_role_select: boolean;
    service_role_insert: boolean;
    service_role_delete: boolean;
    service_role_truncate: boolean;
    service_role_table_update: boolean;
    service_role_status_update: boolean;
    service_role_http_update: boolean;
    service_role_error_update: boolean;
    service_role_id_update: boolean;
    service_role_updated_at_update: boolean;
    service_role_any_column_insert: boolean;
    service_role_identity_update: boolean;
    service_role_correlation_update: boolean;
    service_role_nonce_update: boolean;
    service_role_scheduled_at_update: boolean;
    service_role_claimed_at_update: boolean;
    api_insert: boolean;
    api_update: boolean;
    api_delete: boolean;
    api_truncate: boolean;
    api_any_column_insert: boolean;
    api_any_column_update: boolean;
    discovery_insert: boolean;
    discovery_update: boolean;
    discovery_delete: boolean;
    discovery_truncate: boolean;
    discovery_any_column_insert: boolean;
    discovery_any_column_update: boolean;
  }[];
  assert.deepEqual(globalDmlPrivileges[0], {
    service_role_select: true,
    service_role_insert: false,
    service_role_delete: false,
    service_role_truncate: false,
    service_role_table_update: false,
    service_role_status_update: true,
    service_role_http_update: true,
    service_role_error_update: true,
    service_role_id_update: false,
    service_role_updated_at_update: false,
    service_role_any_column_insert: false,
    service_role_identity_update: false,
    service_role_correlation_update: false,
    service_role_nonce_update: false,
    service_role_scheduled_at_update: false,
    service_role_claimed_at_update: false,
    api_insert: false,
    api_update: false,
    api_delete: false,
    api_truncate: false,
    api_any_column_insert: false,
    api_any_column_update: false,
    discovery_insert: false,
    discovery_update: false,
    discovery_delete: false,
    discovery_truncate: false,
    discovery_any_column_insert: false,
    discovery_any_column_update: false,
  });

  const legacyInsertIdentity = requestIdentity(21, '09', futureTestDay);
  let legacyDirectInsert = 'DENIED';
  try {
    await primary.begin(async (transaction) => {
      await transaction.unsafe('SET LOCAL ROLE service_role');
      const currentRole = await transaction<{ role_name: string }[]>`
        SELECT current_user AS role_name
      `;
      assert.equal(currentRole[0]?.role_name, 'service_role');
      await transaction.unsafe(
        'INSERT INTO public.daily6_scheduler_dispatches ' +
          '(request_identity, correlation_id, dispatch_nonce, scheduled_at, status) ' +
          "VALUES ($1, $2::uuid, $3::uuid, (($4::date + ($5 || ':07:00')::time) AT TIME ZONE 'America/Sao_Paulo'), 'CLAIMED')",
        [
          legacyInsertIdentity,
          crypto.randomUUID(),
          crypto.randomUUID(),
          new Date(futureTestDay).toISOString().slice(0, 10),
          '09',
        ],
      );
      throw new Error('LEGACY_DIRECT_INSERT_UNEXPECTEDLY_ALLOWED');
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'LEGACY_DIRECT_INSERT_UNEXPECTEDLY_ALLOWED') {
      legacyDirectInsert = 'ALLOWED';
    } else if ((error as { code?: string }).code !== '42501') {
      throw error;
    }
  }
  assert.equal(legacyDirectInsert, 'DENIED');
  const legacyInsertCount = await primary<{ count: number }[]>`
    SELECT count(*)::integer AS count
    FROM public.daily6_scheduler_dispatches
    WHERE request_identity = ${legacyInsertIdentity}
  `;
  assert.equal(legacyInsertCount[0]?.count, 0);

  // This claim test is intentionally last: A1 does not permit a generic
  // finalizer to release a workflow claim, so the disposable DB stays fenced.
  const recentAccepted = await insertDispatch(19, '13', 'DISPATCH_ACCEPTED', futureTestDay);
  assert.equal(await reap(), baselineExpiredUnclaimed);
  assert.deepEqual(await statusFor(recentAccepted.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  assert.equal(await claim(recentAccepted.identity, recentAccepted.nonce), true);
  assert.equal(await claim(recentAccepted.identity, recentAccepted.nonce), false);
  assert.deepEqual(await statusFor(recentAccepted.nonce), {
    status: 'WORKFLOW_CLAIMED',
    error_class: null,
  });
  assert.equal(await finalize(recentAccepted.nonce, 'WORKFLOW_SUCCEEDED'), false);
  assert.equal(await finalize(recentAccepted.nonce, 'WORKFLOW_FAILED'), false);
  assert.equal(await activeFenceCount(), 1);

  for (const terminalStatus of ['WORKFLOW_SUCCEEDED', 'WORKFLOW_FAILED'] as const) {
    const directTransition = await updateStatusAsServiceRole(recentAccepted.nonce, terminalStatus);
    assert.equal(directTransition.code, 'P0001');
    assert.match(
      directTransition.message,
      new RegExp(`DAILY6_SCHEDULER_INVALID_TRANSITION:WORKFLOW_CLAIMED->${terminalStatus}`, 'u'),
    );
    assert.deepEqual(await statusFor(recentAccepted.nonce), {
      status: 'WORKFLOW_CLAIMED',
      error_class: null,
    });
    assert.equal(await activeFenceCount(), 1);
  }

  assert.equal(await finalizeAsDiscoveryRuntime(recentAccepted.nonce), false);
  assert.deepEqual(await statusFor(recentAccepted.nonce), {
    status: 'WORKFLOW_CLAIMED',
    error_class: null,
  });
  const identityUpdate = await updateIdentityAsServiceRole(recentAccepted.nonce);
  assert.equal(identityUpdate.code, '42501');
  const persistedIdentity = await primary<{ request_identity: string }[]>`
    SELECT request_identity
    FROM public.daily6_scheduler_dispatches
    WHERE dispatch_nonce = ${recentAccepted.nonce}::uuid
  `;
  assert.equal(persistedIdentity[0]?.request_identity, recentAccepted.identity);
  const directDelete = await deleteAsServiceRole(recentAccepted.nonce);
  assert.equal(directDelete.code, '42501');
  assert.deepEqual(await statusFor(recentAccepted.nonce), {
    status: 'WORKFLOW_CLAIMED',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 1);

  const terminalDispatch = await insertDispatch(18, '09', 'DISPATCH_REJECTED', futureTestDay);
  const terminalToActive = await updateStatusAsServiceRole(terminalDispatch.nonce, 'CLAIMED');
  assert.equal(terminalToActive.code, 'P0001');
  assert.match(
    terminalToActive.message,
    /DAILY6_SCHEDULER_INVALID_TRANSITION:DISPATCH_REJECTED->CLAIMED/u,
  );
  assert.deepEqual(await statusFor(terminalDispatch.nonce), {
    status: 'DISPATCH_REJECTED',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 1);

  const durableFenceRejection = await reserve(primary, 20, '16');
  assert.equal(durableFenceRejection.status, 'GLOBAL_EXECUTION_FENCE_BUSY');
  assert.deepEqual(await statusFor(durableFenceRejection.nonce), {
    status: 'DISPATCH_REJECTED',
    error_class: 'GLOBAL_EXECUTION_FENCE_BUSY',
  });
  const terminalMetadataUpdate = await updateRejectedMetadataAsServiceRole(
    durableFenceRejection.nonce,
  );
  assert.equal(terminalMetadataUpdate.code, 'P0001');
  assert.match(
    terminalMetadataUpdate.message,
    /DAILY6_SCHEDULER_INVALID_TRANSITION:DISPATCH_REJECTED->DISPATCH_REJECTED/u,
  );
  assert.deepEqual(await statusFor(durableFenceRejection.nonce), {
    status: 'DISPATCH_REJECTED',
    error_class: 'GLOBAL_EXECUTION_FENCE_BUSY',
  });
  assert.equal(await activeFenceCount(), 1);

  // Keep the next guarded integration script isolated while preserving the
  // active-fence assertions above.
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

  // Edge result patches may record GitHub's three outcome classes, while
  // service-role DML may not claim or fail a dispatch directly.
  const acceptedPatch = await reserve(primary, 50, '09');
  assert.equal(acceptedPatch.status, 'CLAIMED');
  const acceptedResult = await updateStatusAsServiceRole(acceptedPatch.nonce, 'DISPATCH_ACCEPTED');
  assert.equal(acceptedResult.code, null);
  assert.deepEqual(await statusFor(acceptedPatch.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  assert.equal(await finalizeAsDiscoveryRuntime(acceptedPatch.nonce), true);
  assert.equal(await activeFenceCount(), 0);

  const rejectedPatch = await reserve(primary, 51, '13');
  assert.equal(rejectedPatch.status, 'CLAIMED');
  const rejectedResult = await updateStatusAsServiceRole(rejectedPatch.nonce, 'DISPATCH_REJECTED');
  assert.equal(rejectedResult.code, null);
  assert.deepEqual(await statusFor(rejectedPatch.nonce), {
    status: 'DISPATCH_REJECTED',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 0);

  const ambiguousPatch = await reserve(primary, 52, '16');
  assert.equal(ambiguousPatch.status, 'CLAIMED');
  const ambiguousResult = await updateStatusAsServiceRole(
    ambiguousPatch.nonce,
    'DISPATCH_AMBIGUOUS',
  );
  assert.equal(ambiguousResult.code, null);
  assert.deepEqual(await statusFor(ambiguousPatch.nonce), {
    status: 'DISPATCH_AMBIGUOUS',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 1);
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

  // A P1 regression: denied direct transitions must preserve the global
  // fence, including while another identity attempts a reservation.
  const directClaimed = await reserve(primary, 53, '09');
  assert.equal(directClaimed.status, 'CLAIMED');
  const directClaimedFailure = await updateStatusAsServiceRole(
    directClaimed.nonce,
    'WORKFLOW_FAILED',
  );
  assert.equal(directClaimedFailure.code, 'P0001', directClaimedFailure.message);
  assert.match(directClaimedFailure.message, /DAILY6_SCHEDULER_FAILURE_AUTHORITY_REQUIRED/u);
  const directClaimedClaim = await updateStatusAsServiceRole(
    directClaimed.nonce,
    'WORKFLOW_CLAIMED',
  );
  assert.equal(directClaimedClaim.code, 'P0001', directClaimedClaim.message);
  assert.match(directClaimedClaim.message, /DAILY6_SCHEDULER_CLAIM_AUTHORITY_REQUIRED/u);
  assert.deepEqual(await statusFor(directClaimed.nonce), {
    status: 'CLAIMED',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 1);
  const deniedClaimBusy = await reserve(primary, 54, '13');
  assert.equal(deniedClaimBusy.status, 'GLOBAL_EXECUTION_FENCE_BUSY');
  assert.equal(await activeFenceCount(), 1);

  const [racedTerminalization, racedReservation] = await Promise.all([
    updateStatusAsServiceRole(directClaimed.nonce, 'WORKFLOW_FAILED'),
    reserve(secondary, 55, '16'),
  ]);
  assert.equal(racedTerminalization.code, 'P0001', racedTerminalization.message);
  assert.match(racedTerminalization.message, /DAILY6_SCHEDULER_FAILURE_AUTHORITY_REQUIRED/u);
  assert.equal(racedReservation.status, 'GLOBAL_EXECUTION_FENCE_BUSY');
  assert.equal(await activeFenceCount(), 1);

  // The SECURITY DEFINER finalizer remains authorized for preclaim failure.
  assert.equal(await finalizeAsDiscoveryRuntime(directClaimed.nonce), true);
  assert.deepEqual(await statusFor(directClaimed.nonce), {
    status: 'WORKFLOW_FAILED',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 0);

  // A direct accepted-result PATCH remains supported, but only the claim RPC
  // may advance it to WORKFLOW_CLAIMED.
  const directAccepted = await reserve(primary, 56, '09');
  assert.equal(directAccepted.status, 'CLAIMED');
  const acceptedStatus = await updateStatusAsServiceRole(directAccepted.nonce, 'DISPATCH_ACCEPTED');
  assert.equal(acceptedStatus.code, null);
  assert.deepEqual(await statusFor(directAccepted.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  const directAcceptedFailure = await updateStatusAsServiceRole(
    directAccepted.nonce,
    'WORKFLOW_FAILED',
  );
  assert.equal(directAcceptedFailure.code, 'P0001', directAcceptedFailure.message);
  assert.match(directAcceptedFailure.message, /DAILY6_SCHEDULER_FAILURE_AUTHORITY_REQUIRED/u);
  const directAcceptedClaim = await updateStatusAsServiceRole(
    directAccepted.nonce,
    'WORKFLOW_CLAIMED',
  );
  assert.equal(directAcceptedClaim.code, 'P0001', directAcceptedClaim.message);
  assert.match(directAcceptedClaim.message, /DAILY6_SCHEDULER_CLAIM_AUTHORITY_REQUIRED/u);
  assert.equal(await activeFenceCount(), 1);

  const [racedAcceptedFailure, racedAcceptedReservation] = await Promise.all([
    updateStatusAsServiceRole(directAccepted.nonce, 'WORKFLOW_FAILED'),
    reserve(secondary, 57, '13'),
  ]);
  assert.equal(racedAcceptedFailure.code, 'P0001', racedAcceptedFailure.message);
  assert.equal(racedAcceptedReservation.status, 'GLOBAL_EXECUTION_FENCE_BUSY');
  assert.equal(await activeFenceCount(), 1);

  // Only the SECURITY DEFINER claim RPC may claim an accepted dispatch, and
  // generic failure finalization remains unavailable after the claim.
  assert.equal(await claim(directAccepted.identity, directAccepted.nonce), true);
  assert.deepEqual(await statusFor(directAccepted.nonce), {
    status: 'WORKFLOW_CLAIMED',
    error_class: null,
  });
  assert.equal(await finalizeAsDiscoveryRuntime(directAccepted.nonce), false);
  assert.equal(await activeFenceCount(), 1);
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

  // Apply the additive lower-bound migration twice to prove it is idempotent.
  // The helper takes an explicit clock only for deterministic, read-only
  // boundary tests; the mutating RPC always passes clock_timestamp().
  await primary.unsafe(claimWindowMigration);
  await primary.unsafe(claimWindowMigration);
  await primary.unsafe(reservationWindowMigration);
  await primary.unsafe(reservationWindowMigration);

  const claimWindowPrivileges = await primary<
    {
      helper_anon_execute: boolean;
      helper_authenticated_execute: boolean;
      helper_api_execute: boolean;
      helper_discovery_execute: boolean;
      helper_service_execute: boolean;
      claim_discovery_execute: boolean;
    }[]
  >`
    SELECT
      has_function_privilege(
        'anon',
        'lead_finder_internal.daily6_scheduler_claim_window_open(text,timestamptz,timestamptz)',
        'EXECUTE'
      ) AS helper_anon_execute,
      has_function_privilege(
        'authenticated',
        'lead_finder_internal.daily6_scheduler_claim_window_open(text,timestamptz,timestamptz)',
        'EXECUTE'
      ) AS helper_authenticated_execute,
      has_function_privilege(
        'lead_finder_api_runtime',
        'lead_finder_internal.daily6_scheduler_claim_window_open(text,timestamptz,timestamptz)',
        'EXECUTE'
      ) AS helper_api_execute,
      has_function_privilege(
        'lead_finder_discovery_runtime',
        'lead_finder_internal.daily6_scheduler_claim_window_open(text,timestamptz,timestamptz)',
        'EXECUTE'
      ) AS helper_discovery_execute,
      has_function_privilege(
        'service_role',
        'lead_finder_internal.daily6_scheduler_claim_window_open(text,timestamptz,timestamptz)',
        'EXECUTE'
      ) AS helper_service_execute,
      has_function_privilege(
        'lead_finder_discovery_runtime',
        'lead_finder_internal.claim_daily6_scheduler_dispatch(text,uuid)',
        'EXECUTE'
      ) AS claim_discovery_execute
  `;
  assert.deepEqual(claimWindowPrivileges[0], {
    helper_anon_execute: false,
    helper_authenticated_execute: false,
    helper_api_execute: false,
    helper_discovery_execute: false,
    helper_service_execute: false,
    claim_discovery_execute: true,
  });

  const reservationPrivileges = await primary<
    {
      reservation_service_execute: boolean;
      reservation_anon_execute: boolean;
      reservation_api_execute: boolean;
      reservation_discovery_execute: boolean;
      helper_service_execute: boolean;
      helper_reservation_owner_execute: boolean;
    }[]
  >`
    SELECT
      has_function_privilege(
        'service_role',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)',
        'EXECUTE'
      ) AS reservation_service_execute,
      has_function_privilege(
        'anon',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)',
        'EXECUTE'
      ) AS reservation_anon_execute,
      has_function_privilege(
        'lead_finder_api_runtime',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)',
        'EXECUTE'
      ) AS reservation_api_execute,
      has_function_privilege(
        'lead_finder_discovery_runtime',
        'public.reserve_daily6_scheduler_dispatch(text,uuid,uuid,timestamptz)',
        'EXECUTE'
      ) AS reservation_discovery_execute,
      has_function_privilege(
        'service_role',
        'lead_finder_internal.daily6_scheduler_claim_window_open(text,timestamptz,timestamptz)',
        'EXECUTE'
      ) AS helper_service_execute,
      has_function_privilege(
        pg_catalog.pg_get_userbyid(reservation_function.proowner),
        'lead_finder_internal.daily6_scheduler_claim_window_open(text,timestamptz,timestamptz)',
        'EXECUTE'
      ) AS helper_reservation_owner_execute
    FROM pg_catalog.pg_proc AS reservation_function
    JOIN pg_catalog.pg_namespace AS reservation_schema
      ON reservation_schema.oid = reservation_function.pronamespace
    WHERE reservation_schema.nspname = 'public'
      AND reservation_function.proname = 'reserve_daily6_scheduler_dispatch'
      AND reservation_function.pronargs = 4
  `;
  assert.deepEqual(reservationPrivileges[0], {
    reservation_service_execute: true,
    reservation_anon_execute: false,
    reservation_api_execute: false,
    reservation_discovery_execute: false,
    helper_service_execute: false,
    helper_reservation_owner_execute: true,
  });

  const deterministicWindowDate = '2026-12-07';
  const boundaryCases = [
    {
      slot: '09',
      localScheduledAt: '09:07:00',
      beforeScheduledAt: '09:06:59.999999',
      lastMicrosecondBeforeDeadline: '13:00:00.999999',
      atExclusiveDeadline: '13:00:01',
    },
    {
      slot: '13',
      localScheduledAt: '13:07:00',
      beforeScheduledAt: '13:06:59.999999',
      lastMicrosecondBeforeDeadline: '15:00:00.999999',
      atExclusiveDeadline: '15:00:01',
    },
    {
      slot: '16',
      localScheduledAt: '16:07:00',
      beforeScheduledAt: '16:06:59.999999',
      lastMicrosecondBeforeDeadline: '20:00:00.999999',
      atExclusiveDeadline: '20:00:01',
    },
  ] as const;
  for (const boundary of boundaryCases) {
    const scheduledAt = `${deterministicWindowDate}T${boundary.localScheduledAt}-03:00`;
    const beforeScheduledAt = `${deterministicWindowDate}T${boundary.beforeScheduledAt}-03:00`;
    const lastMicrosecondBeforeDeadline = `${deterministicWindowDate}T${boundary.lastMicrosecondBeforeDeadline}-03:00`;
    const atExclusiveDeadline = `${deterministicWindowDate}T${boundary.atExclusiveDeadline}-03:00`;
    assert.equal(
      await claimWindowOpen(boundary.slot, scheduledAt, beforeScheduledAt),
      false,
      `slot ${boundary.slot} must reject a pre-schedule clock`,
    );
    assert.equal(
      await claimWindowOpen(boundary.slot, scheduledAt, scheduledAt),
      true,
      `slot ${boundary.slot} must allow the exact scheduled instant`,
    );
    assert.equal(
      await claimWindowOpen(boundary.slot, scheduledAt, lastMicrosecondBeforeDeadline),
      true,
      `slot ${boundary.slot} must allow the last microsecond before its deadline`,
    );
    assert.equal(
      await claimWindowOpen(boundary.slot, scheduledAt, atExclusiveDeadline),
      false,
      `slot ${boundary.slot} must reject its exclusive deadline`,
    );
  }
  assert.equal(
    await claimWindowOpen(
      '10',
      `${deterministicWindowDate}T10:07:00-03:00`,
      `${deterministicWindowDate}T10:07:00-03:00`,
    ),
    false,
  );
  const wrongMinuteScheduledAt = `${deterministicWindowDate}T09:08:00-03:00`;
  assert.equal(await claimWindowOpen('09', wrongMinuteScheduledAt, wrongMinuteScheduledAt), false);
  assert.equal(
    await claimWindowOpen('09', `${deterministicWindowDate}T09:07:00-03:00`, null),
    false,
  );
  assert.equal(await claimWindowOpen('09', null, null), false);

  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;
  const futureReservationIdentity = requestIdentity(59, '09', futureTestDay);
  await assert.rejects(
    reserveAsServiceRole(59, '09', futureTestDay),
    /DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW/u,
  );
  assert.equal(await rowCountForIdentity(futureReservationIdentity), 0);
  assert.equal(await activeFenceCount(), 0, 'future reservations must not occupy the global fence');

  const expiredReservationIdentity = requestIdentity(58, '13', expiredTestDay);
  await assert.rejects(
    reserveAsServiceRole(58, '13', expiredTestDay),
    /DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW/u,
  );
  assert.equal(await rowCountForIdentity(expiredReservationIdentity), 0);
  assert.equal(await activeFenceCount(), 0, 'expired reservations must not occupy the global fence');

  const existingFuture = await insertDispatch(57, '16', 'DISPATCH_ACCEPTED', futureTestDay);
  const existingFutureReplay = await reserveAsServiceRole(57, '16', futureTestDay);
  assert.equal(existingFutureReplay.status, 'IDENTITY_ALREADY_EXISTS');
  assert.equal(await rowCountForIdentity(existingFuture.identity), 1);
  assert.equal(await activeFenceCount(), 1, 'existing identity state must be preserved');
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

  const earlyAccepted = await insertDispatch(59, '09', 'DISPATCH_ACCEPTED', futureTestDay);
  const earlyClaim = await claim(earlyAccepted.identity, earlyAccepted.nonce);
  assert.equal(earlyClaim, false, 'EARLY_WORKFLOW_CLAIM_REJECTED');
  assert.deepEqual(await statusFor(earlyAccepted.nonce), {
    status: 'DISPATCH_ACCEPTED',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 1, 'early rejection must preserve the active fence');
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

  // Deterministically simulate a reservation window closing while a write is
  // in progress. This override exists only in the disposable integration DB
  // and is restored from migration 0079 in finally before other scripts use it.
  reservationWindowTestSequence = `daily6_reservation_window_test_${crypto.randomUUID().replaceAll('-', '')}`;
  await primary.unsafe(
    `CREATE SEQUENCE public.${reservationWindowTestSequence} START WITH 1 INCREMENT BY 1`,
  );
  await primary.unsafe(`
    DO $$
    DECLARE reservation_owner name;
    BEGIN
      SELECT pg_catalog.pg_get_userbyid(reservation_function.proowner)
        INTO reservation_owner
        FROM pg_catalog.pg_proc AS reservation_function
        JOIN pg_catalog.pg_namespace AS reservation_schema
          ON reservation_schema.oid = reservation_function.pronamespace
       WHERE reservation_schema.nspname = 'public'
         AND reservation_function.proname = 'reserve_daily6_scheduler_dispatch'
         AND reservation_function.pronargs = 4;
      IF reservation_owner IS NULL THEN
        RAISE EXCEPTION 'DAILY6_TEST_RESERVATION_OWNER_NOT_FOUND';
      END IF;
      EXECUTE format(
        'GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.%I TO %I',
        '${reservationWindowTestSequence}',
        reservation_owner
      );
    END
    $$;
  `);
  await primary.unsafe(`
    CREATE OR REPLACE FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(
      p_slot text,
      p_scheduled_at timestamptz,
      p_now timestamptz
    )
    RETURNS boolean
    LANGUAGE plpgsql
    VOLATILE
    SET search_path = pg_catalog
    AS $test_helper$
    DECLARE invocation bigint;
    BEGIN
      invocation := pg_catalog.nextval(
        'public.${reservationWindowTestSequence}'::pg_catalog.regclass
      );
      RETURN invocation % 2 = 1;
    END
    $test_helper$;
  `);
  reservationWindowHelperOverridden = true;

  // Keep the disposable reservation-window helper open to exercise the
  // successful insert, idempotent replay, and global-fence rejection paths.
  await primary.unsafe(`
    CREATE OR REPLACE FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(
      p_slot text,
      p_scheduled_at timestamptz,
      p_now timestamptz
    )
    RETURNS boolean
    LANGUAGE plpgsql
    VOLATILE
    SET search_path = pg_catalog
    AS $test_helper$
    BEGIN
      RETURN true;
    END
    $test_helper$;
  `);

  const acceptedReservation = await reserveAsServiceRole(56, '09', futureTestDay);
  assert.equal(acceptedReservation.status, 'CLAIMED');
  assert.equal(await rowCountForIdentity(acceptedReservation.identity), 1);
  assert.deepEqual(await statusFor(acceptedReservation.nonce), {
    status: 'CLAIMED',
    error_class: null,
  });
  assert.equal(await activeFenceCount(), 1);

  const acceptedReservationReplay = await reserveAsServiceRole(56, '09', futureTestDay);
  assert.equal(acceptedReservationReplay.status, 'IDENTITY_ALREADY_EXISTS');
  assert.equal(await rowCountForIdentity(acceptedReservation.identity), 1);
  assert.equal(await activeFenceCount(), 1);

  const busyFenceIdentity = requestIdentity(54, '13', futureTestDay);
  const busyFenceResult = await reserveAsServiceRole(54, '13', futureTestDay);
  assert.equal(busyFenceResult.status, 'GLOBAL_EXECUTION_FENCE_BUSY');
  assert.equal(await rowCountForIdentity(busyFenceIdentity), 1);
  assert.deepEqual(await statusFor(busyFenceResult.nonce), {
    status: 'DISPATCH_REJECTED',
    error_class: 'GLOBAL_EXECUTION_FENCE_BUSY',
  });
  assert.equal(await rowCountForIdentity(acceptedReservation.identity), 1);
  assert.equal(await activeFenceCount(), 1, 'busy reservation must preserve the original active fence');
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

  // Switch back to the alternating helper: true before the write, false after
  // it. This proves the statement rolls back if the window closes mid-write.
  await primary.unsafe(`
    CREATE OR REPLACE FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(
      p_slot text,
      p_scheduled_at timestamptz,
      p_now timestamptz
    )
    RETURNS boolean
    LANGUAGE plpgsql
    VOLATILE
    SET search_path = pg_catalog
    AS $test_helper$
    DECLARE invocation bigint;
    BEGIN
      invocation := pg_catalog.nextval(
        'public.${reservationWindowTestSequence}'::pg_catalog.regclass
      );
      RETURN invocation % 2 = 1;
    END
    $test_helper$;
  `);

  const postInsertRollbackIdentity = requestIdentity(56, '09', futureTestDay);
  await assert.rejects(
    reserveAsServiceRole(56, '09', futureTestDay),
    /DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW/u,
  );
  assert.equal(await rowCountForIdentity(postInsertRollbackIdentity), 0);
  assert.equal(await activeFenceCount(), 0, 'late post-insert rejection must roll back its row');

  const activeFenceFixture = await insertDispatch(55, '16', 'CLAIMED', futureTestDay);
  const busyRollbackIdentity = requestIdentity(54, '13', futureTestDay);
  await assert.rejects(
    reserveAsServiceRole(54, '13', futureTestDay),
    /DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW/u,
  );
  assert.equal(await rowCountForIdentity(busyRollbackIdentity), 0);
  assert.equal(await rowCountForIdentity(activeFenceFixture.identity), 1);
  assert.equal(await activeFenceCount(), 1, 'late busy-fence rejection must preserve only the original fence');
  await primary`TRUNCATE TABLE public.daily6_scheduler_dispatches`;

  console.log('daily6-scheduler-orphan-reaper.integration PASS');
} finally {
  try {
    if (reservationWindowHelperOverridden) {
      await primary.unsafe(claimWindowMigration);
      await primary.unsafe(reservationWindowMigration);
    }
    if (reservationWindowTestSequence) {
      await primary.unsafe(
        `DROP SEQUENCE IF EXISTS public.${reservationWindowTestSequence}`,
      );
    }
  } finally {
    await Promise.all([primary.end(), secondary.end()]);
  }
}
