import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migration = await readFile(
  new URL(
    '../../../database/migrations/0076_daily6_unclaimed_dispatch_reaper.sql',
    import.meta.url,
  ),
  'utf8',
);
const integration = await readFile(
  new URL('../../../scripts/daily6-scheduler-orphan-reaper.integration.ts', import.meta.url),
  'utf8',
);
const terminalizationIntegration = await readFile(
  new URL('../../../scripts/daily6-scheduler-terminalization.integration.ts', import.meta.url),
  'utf8',
);
const schedulerCore = await readFile(
  new URL('../../../deploy/supabase/functions/daily6-github-scheduler/core.ts', import.meta.url),
  'utf8',
);
const ciWorkflow = await readFile(
  new URL('../../../.github/workflows/ci.yml', import.meta.url),
  'utf8',
).then((content) => content.replaceAll('\r\n', '\n'));
const reaperFunction = migration.slice(
  migration.indexOf('CREATE OR REPLACE FUNCTION public.reap_daily6_unclaimed_dispatches()'),
  migration.indexOf('REVOKE ALL ON FUNCTION public.reap_daily6_unclaimed_dispatches()'),
);

describe('Daily-6 unclaimed-dispatch reaper migration', () => {
  it('exposes only the narrow RPC through the already exposed public schema', () => {
    expect(migration).toContain(
      'CREATE OR REPLACE FUNCTION public.reap_daily6_unclaimed_dispatches()',
    );
    expect(migration).toContain('SET search_path = pg_catalog, public');
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.reap_daily6_unclaimed_dispatches() FROM PUBLIC',
    );
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.reap_daily6_unclaimed_dispatches() TO service_role',
    );
    expect(migration).toContain("NOTIFY pgrst, 'reload schema'");
    expect(migration).not.toContain('lead_finder_internal.reap_daily6_unclaimed_dispatches');
  });

  it('preserves slot-specific lateness windows and terminalizes only expired unclaimed dispatches', () => {
    const slotDeadlines = [
      { slot: '09', schedulerDeadline: '13:00:00', reaperDeadline: '13:10' },
      { slot: '13', schedulerDeadline: '15:00:00', reaperDeadline: '15:10' },
      { slot: '16', schedulerDeadline: '20:00:00', reaperDeadline: '20:10' },
    ] as const;

    for (const { slot, schedulerDeadline, reaperDeadline } of slotDeadlines) {
      expect(schedulerCore).toMatch(
        new RegExp(`'${slot}':\\s*\\{[^}]*localDeadline: '${schedulerDeadline}'`, 'u'),
      );
      expect(migration).toContain(`WHEN '${slot}' THEN TIME '${reaperDeadline}'`);
    }
    expect(migration).toContain("WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED')");
    expect(migration).toContain("WHEN 'CLAIMED' THEN 'DISPATCH_OUTCOME_NOT_RECORDED_BY_DEADLINE'");
    expect(migration).toContain("'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE'");
    expect(migration).toContain('daily6_scheduler_dispatches_unclaimed_scheduled_at_idx');
    expect(reaperFunction).toContain("split_part(request_identity, '|', 2) IN ('09', '13', '16')");
    expect(reaperFunction).toContain(") = split_part(request_identity, '|', 1)");
    expect(reaperFunction).toContain(") = split_part(request_identity, '|', 2) || ':07'");
    expect(migration).not.toContain('GMAIL');
    expect(migration).not.toContain('provider');
  });

  it('enforces the same inclusive slot deadline inside the database claim RPC', () => {
    expect(migration).toContain(
      'CREATE OR REPLACE FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(',
    );
    expect(migration).toContain('SET search_path = pg_catalog');
    expect(migration).toContain(
      "split_part(dispatch.request_identity, '|', 2) IN ('09', '13', '16')",
    );
    expect(migration).toContain("WHEN '09' THEN TIME '13:00:01'");
    expect(migration).toContain("WHEN '13' THEN TIME '15:00:01'");
    expect(migration).toContain("WHEN '16' THEN TIME '20:00:01'");
    expect(migration).toContain('clock_timestamp() < (');
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(text, uuid)',
    );
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(text, uuid)',
    );
    expect(migration).not.toContain(
      'GRANT SELECT ON TABLE public.daily6_scheduler_dispatches TO lead_finder_discovery_runtime',
    );
  });

  it('limits mutating integration fixtures to a dedicated local or ephemeral CI database', () => {
    for (const script of [integration, terminalizationIntegration]) {
      expect(script).toContain("database.protocol === 'postgres:'");
      expect(script).toContain("database.protocol === 'postgresql:'");
      expect(script).toContain("databaseName === 'daily6_orphan_reaper_test'");
      expect(script).toContain("process.env['GITHUB_ACTIONS'] === 'true'");
      expect(script).toContain("process.env['CI'] === 'true'");
      expect(script).toContain(
        "process.env['DAILY6_SCHEDULER_INTEGRATION_TEST_DATABASE'] !== 'true'",
      );
      expect(script).toContain('TRUNCATE TABLE public.daily6_scheduler_dispatches');
    }
    expect(integration).toContain('append-only');
  });

  it('enables the explicit database opt-in for both PostgreSQL integration passes', () => {
    expect(ciWorkflow.match(/DAILY6_SCHEDULER_INTEGRATION_TEST_DATABASE: 'true'/gu)).toHaveLength(
      2,
    );
    expect(ciWorkflow).toMatch(
      /Run deterministic integration — first pass\n\s+env:\n\s+DAILY6_SCHEDULER_INTEGRATION_TEST_DATABASE: 'true'/u,
    );
    expect(ciWorkflow).toMatch(
      /Verify narrow role and migration behavior on PostgreSQL 17\n\s+env:\n\s+DAILY6_SCHEDULER_INTEGRATION_TEST_DATABASE: 'true'/u,
    );
  });
});
