import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migration = await readFile(
  new URL('../../../database/migrations/0078_daily6_global_execution_fence.sql', import.meta.url),
  'utf8',
);
const scheduler = await readFile(
  new URL('../../../deploy/supabase/functions/daily6-github-scheduler/index.ts', import.meta.url),
  'utf8',
);
const reaperIntegration = await readFile(
  new URL('../../../scripts/daily6-scheduler-orphan-reaper.integration.ts', import.meta.url),
  'utf8',
);

describe('Daily-6 global execution fence migration', () => {
  it('serializes active dispatches globally and preserves unresolved states', () => {
    expect(migration).toContain('daily6_scheduler_dispatches_global_active_uidx');
    expect(migration).toContain('ON public.daily6_scheduler_dispatches ((1))');
    for (const status of [
      'CLAIMED',
      'DISPATCH_ACCEPTED',
      'DISPATCH_AMBIGUOUS',
      'WORKFLOW_CLAIMED',
    ]) {
      expect(migration).toContain(`'${status}'`);
    }
    expect(migration).toContain('DAILY6_GLOBAL_EXECUTION_FENCE_PREEXISTING_CONFLICT');
    expect(migration).not.toContain('DELETE FROM public.daily6_scheduler_dispatches');
  });

  it('does not release the fence from a claimed workflow through generic success or failure', () => {
    const trigger = migration.slice(
      migration.indexOf(
        'CREATE OR REPLACE FUNCTION lead_finder_internal.guard_daily6_scheduler_dispatch()',
      ),
      migration.indexOf(
        'REVOKE ALL ON FUNCTION lead_finder_internal.guard_daily6_scheduler_dispatch()',
      ),
    );
    const finalizer = migration.slice(
      migration.indexOf(
        'CREATE OR REPLACE FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(',
      ),
      migration.indexOf(
        'REVOKE ALL ON FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch',
      ),
    );
    expect(trigger).not.toContain(
      "OLD.status = 'WORKFLOW_CLAIMED' AND NEW.status = 'WORKFLOW_FAILED'",
    );
    expect(trigger).not.toContain("OLD.status = 'WORKFLOW_CLAIMED'");
    expect(finalizer).not.toContain(
      "status = 'WORKFLOW_CLAIMED' AND p_terminal_status = 'WORKFLOW_FAILED'",
    );
    expect(finalizer).not.toContain(
      "status = 'WORKFLOW_CLAIMED' AND p_terminal_status = 'WORKFLOW_SUCCEEDED'",
    );
    expect(finalizer).toContain('SET search_path = pg_catalog');
  });

  it('binds privileged status transitions to SECURITY DEFINER function owners', () => {
    const trigger = migration.slice(
      migration.indexOf(
        'CREATE OR REPLACE FUNCTION lead_finder_internal.guard_daily6_scheduler_dispatch()',
      ),
      migration.indexOf(
        'REVOKE ALL ON FUNCTION lead_finder_internal.guard_daily6_scheduler_dispatch()',
      ),
    );
    expect(trigger).toContain('SECURITY INVOKER');
    expect(trigger).toContain('current_user');
    expect(trigger).toContain("'service_role'");
    expect(trigger).toContain("'lead_finder_api_runtime'");
    expect(trigger).toContain("'lead_finder_discovery_runtime'");
    expect(trigger).toContain("function_schema.nspname = 'lead_finder_internal'");
    expect(trigger).toContain("function_record.proname = 'claim_daily6_scheduler_dispatch'");
    expect(trigger).toContain("function_record.proname = 'finalize_daily6_scheduler_dispatch'");
    expect(trigger).toContain("function_record.proname = 'reap_daily6_unclaimed_dispatches'");
    expect(trigger).toContain('pg_catalog.pg_proc');
    expect(trigger).toContain('pg_catalog.pg_namespace');
    expect(trigger).toContain('pg_catalog.regrole::oid');
    expect(trigger).toContain('DAILY6_SCHEDULER_CLAIM_AUTHORITY_REQUIRED');
    expect(trigger).toContain('DAILY6_SCHEDULER_FAILURE_AUTHORITY_REQUIRED');
    expect(trigger).not.toContain('session_user');
    expect(trigger).not.toContain('current_setting');
  });

  it('reserves through a narrowly granted security-definer RPC and returns durable conflict classes', () => {
    const reservation = migration.slice(
      migration.indexOf('CREATE OR REPLACE FUNCTION public.reserve_daily6_scheduler_dispatch('),
      migration.indexOf('REVOKE ALL ON FUNCTION public.reserve_daily6_scheduler_dispatch'),
    );
    expect(reservation).toContain('SECURITY DEFINER');
    expect(reservation).toContain('SET search_path = pg_catalog');
    expect(reservation).toContain('pg_advisory_xact_lock');
    expect(reservation).toContain("'GLOBAL_EXECUTION_FENCE_BUSY'");
    expect(reservation).toContain("'IDENTITY_ALREADY_EXISTS'");
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.reserve_daily6_scheduler_dispatch(text, uuid, uuid, timestamptz)\n  FROM PUBLIC',
    );
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.reserve_daily6_scheduler_dispatch',
    );
    expect(migration).toContain("'lead_finder_api_runtime'");
    expect(migration).toContain("'lead_finder_discovery_runtime'");
    expect(migration).not.toMatch(
      /GRANT\s+[^;]*\bINSERT\b[^;]*\s+ON\s+TABLE\s+public\.daily6_scheduler_dispatches/u,
    );
    expect(migration).not.toMatch(
      /GRANT\s+UPDATE\s+ON\s+TABLE\s+public\.daily6_scheduler_dispatches/u,
    );
    expect(migration).toContain("NOTIFY pgrst, 'reload schema'");
    expect(scheduler).toContain('/rest/v1/rpc/reserve_daily6_scheduler_dispatch');
    expect(scheduler).not.toContain('daily6_scheduler_dispatches?on_conflict=request_identity');
  });

  it('requires the global fence migration to fail closed on multiple pre-existing active rows', () => {
    expect(migration).toContain('IF active_dispatch_count > 1 THEN');
    expect(migration).toContain("'DISPATCH_AMBIGUOUS'");
    expect(migration).toContain("'WORKFLOW_CLAIMED'");
    expect(reaperIntegration).toContain('DAILY6_GLOBAL_EXECUTION_FENCE_PREEXISTING_CONFLICT');
    expect(reaperIntegration).toContain('active_count: 2, global_index_exists: false');
    expect(migration).not.toMatch(
      /UPDATE\s+public\.daily6_scheduler_dispatches[\s\S]*?SET\s+status\s*=\s*'WORKFLOW_FAILED'[\s\S]*?WHERE\s+status\s+IN\s*\([\s\S]*?'DISPATCH_AMBIGUOUS'/u,
    );
  });

  it('keeps the legacy finalizer callable only by the discovery runtime', () => {
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid, text)\n  FROM PUBLIC',
    );
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid, text) FROM %I',
    );
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid, text)\n      TO lead_finder_discovery_runtime',
    );
  });

  it('makes the reservation RPC the only direct row admission path', () => {
    expect(migration).toContain(
      'REVOKE INSERT, UPDATE, DELETE, TRUNCATE\n    ON TABLE public.daily6_scheduler_dispatches FROM PUBLIC',
    );
    expect(migration).toContain(
      'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.daily6_scheduler_dispatches FROM %I',
    );
    expect(migration).toContain(
      'REVOKE INSERT (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status, github_http_status, error_class, claimed_at, updated_at) ON TABLE public.daily6_scheduler_dispatches FROM %I',
    );
    expect(migration).toContain(
      'REVOKE UPDATE (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status, github_http_status, error_class, claimed_at, updated_at) ON TABLE public.daily6_scheduler_dispatches FROM %I',
    );
    expect(migration).toContain(
      'REVOKE INSERT (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status,',
    );
    expect(migration).toContain(
      'REVOKE UPDATE (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status,',
    );
    expect(migration).toContain('GRANT UPDATE (status, github_http_status, error_class)');
    expect(migration).not.toMatch(
      /GRANT\s+[^;]*INSERT[^;]*ON\s+TABLE\s+public\.daily6_scheduler_dispatches/u,
    );
  });

  it('replays the older reaper migration before restoring the global-fence contract', () => {
    expect(reaperIntegration.indexOf('await primary.unsafe(migration);')).toBeLessThan(
      reaperIntegration.indexOf('await primary.unsafe(globalFenceMigration);'),
    );
  });
});
