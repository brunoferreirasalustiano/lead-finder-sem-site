import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migration = await readFile(
  new URL('../../../database/migrations/0080_daily6_reservation_time_bound.sql', import.meta.url),
  'utf8',
);
const integration = await readFile(
  new URL('../../../scripts/daily6-scheduler-orphan-reaper.integration.ts', import.meta.url),
  'utf8',
);
const edge = await readFile(
  new URL('../../../deploy/supabase/functions/daily6-github-scheduler/index.test.ts', import.meta.url),
  'utf8',
);
const reservation = migration.slice(
  migration.indexOf('CREATE OR REPLACE FUNCTION public.reserve_daily6_scheduler_dispatch('),
  migration.indexOf(
    'REVOKE ALL ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(',
  ),
);
const reservationWithoutComments = reservation.replace(/--[^\r\n]*/gu, '');

describe('Daily-6 reservation time-bound migration', () => {
  it('is additive, idempotent SQL and preserves the public reservation contract', () => {
    expect(migration.startsWith('BEGIN;')).toBe(true);
    expect(migration.trimEnd().endsWith('COMMIT;')).toBe(true);
    expect(migration).toContain(
      'CREATE OR REPLACE FUNCTION public.reserve_daily6_scheduler_dispatch(\n  p_request_identity text,\n  p_correlation_id uuid,\n  p_dispatch_nonce uuid,\n  p_scheduled_at timestamptz',
    );
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.reserve_daily6_scheduler_dispatch');
    expect(migration).toContain("NOTIFY pgrst, 'reload schema'");
  });

  it('checks identity idempotency before admission and clock only after global serialization', () => {
    const advisoryLock = reservationWithoutComments.indexOf('pg_advisory_xact_lock');
    const identityCheck = reservationWithoutComments.indexOf('IF FOUND THEN');
    const firstClockCheck = reservationWithoutComments.indexOf('clock_timestamp()');
    const claimInsert = reservationWithoutComments.indexOf("'CLAIMED'");
    expect(advisoryLock).toBeGreaterThanOrEqual(0);
    expect(identityCheck).toBeGreaterThan(advisoryLock);
    expect(firstClockCheck).toBeGreaterThan(identityCheck);
    expect(claimInsert).toBeGreaterThan(firstClockCheck);
    expect(reservationWithoutComments).toContain('FOR UPDATE');
    expect(reservationWithoutComments).toContain("reservation_status := 'IDENTITY_ALREADY_EXISTS'");
    expect(reservationWithoutComments).toContain('DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW');
  });

  it('rechecks the shared window after both possible writes and preserves busy-fence semantics', () => {
    const helperCalls = reservationWithoutComments.match(
      /daily6_scheduler_claim_window_open\(/gu,
    );
    expect(helperCalls).toHaveLength(3);
    expect(reservationWithoutComments).toContain("'DISPATCH_REJECTED'");
    expect(reservationWithoutComments).toContain("'GLOBAL_EXECUTION_FENCE_BUSY'");
    expect(reservationWithoutComments).toContain(
      "conflict_constraint = 'daily6_scheduler_dispatches_global_active_uidx'",
    );
    expect(integration).toContain('DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW');
    expect(integration).toContain('await primary.unsafe(reservationWindowMigration)');
  });

  it('grants the helper only to the trusted reservation owner and keeps service-role RPC ACLs narrow', () => {
    expect(migration).toContain('DAILY6_SCHEDULER_RESERVATION_FUNCTION_OWNER_NOT_FOUND');
    expect(migration).toContain('DAILY6_SCHEDULER_RESERVATION_FUNCTION_OWNER_UNTRUSTED');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(text, timestamptz, timestamptz) TO %I');
    expect(migration).toContain("'service_role'\n  ) THEN\n    RAISE EXCEPTION 'DAILY6_SCHEDULER_RESERVATION_FUNCTION_OWNER_UNTRUSTED'");
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.reserve_daily6_scheduler_dispatch');
    expect(migration).not.toMatch(
      /GRANT\s+[^;]*\bINSERT\b[^;]*\s+ON\s+TABLE\s+public\.daily6_scheduler_dispatches/u,
    );
    expect(migration).not.toMatch(
      /GRANT\s+[^;]*\bEXECUTE\b[^;]*daily6_scheduler_claim_window_open[^;]*TO service_role/u,
    );
  });

  it('keeps Edge failures closed before the GitHub dispatch request', () => {
    expect(edge).toContain('DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW');
    expect(edge).toContain("errorClass: 'LEDGER_CLAIM_FAILED'");
    expect(edge).toContain("String(input).includes('api.github.com')");
  });
});
