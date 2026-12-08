import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migration = await readFile(
  new URL('../../../database/migrations/0079_daily6_claim_lower_time_bound.sql', import.meta.url),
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
const claimFunction = migration.slice(
  migration.indexOf(
    'CREATE OR REPLACE FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(',
  ),
  migration.indexOf(
    'REVOKE ALL ON FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(text, uuid)',
  ),
);
const windowFunction = migration.slice(
  migration.indexOf(
    'CREATE OR REPLACE FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(',
  ),
  migration.indexOf(
    'REVOKE ALL ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(',
  ),
);

describe('Daily-6 scheduler claim lower-bound migration', () => {
  it('keeps the supplied-clock predicate pure and denies null or invalid inputs', () => {
    expect(migration.startsWith('BEGIN;')).toBe(true);
    expect(migration.trimEnd().endsWith('COMMIT;')).toBe(true);
    expect(windowFunction).toContain('LANGUAGE sql');
    expect(windowFunction).toContain('STABLE');
    expect(windowFunction).toContain('p_now >= p_scheduled_at');
    expect(windowFunction).toContain('p_now < (');
    expect(windowFunction).toContain("WHEN '09' THEN TIME '13:00:01'");
    expect(windowFunction).toContain("WHEN '13' THEN TIME '15:00:01'");
    expect(windowFunction).toContain("WHEN '16' THEN TIME '20:00:01'");
    expect(windowFunction).toContain("p_slot IN ('09', '13', '16')");
    expect(windowFunction).toContain("'HH24:MI'");
    expect(windowFunction).toContain('COALESCE(');
    expect(windowFunction).toContain('false');
    expect(windowFunction).not.toContain('clock_timestamp()');
    expect(windowFunction).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|TRUNCATE)\b/iu);
  });

  it('makes the mutating claim use the database clock and preserve the existing schedule identity checks', () => {
    expect(claimFunction).toContain('lead_finder_internal.daily6_scheduler_claim_window_open(');
    expect(claimFunction).toContain('clock_timestamp()');
    expect(claimFunction).toContain('FOR UPDATE');
    const claimWithoutComments = claimFunction.replace(/--[^\r\n]*/gu, '');
    expect(claimWithoutComments.indexOf('FOR UPDATE')).toBeLessThan(
      claimWithoutComments.indexOf('clock_timestamp()'),
    );
    expect(claimFunction).toContain("dispatch.status IN ('CLAIMED', 'DISPATCH_ACCEPTED')");
    expect(claimFunction).toContain(
      "split_part(dispatch.request_identity, '|', 2) IN ('09', '13', '16')",
    );
    expect(claimFunction).toContain("'YYYY-MM-DD'");
    expect(claimFunction).toContain("'HH24:MI'");
    expect(claimFunction).toContain("SET status = 'WORKFLOW_CLAIMED'");
    expect(claimFunction).not.toContain('p_now');
  });

  it('limits the policy helper to the claim function owner and reasserts the claim RPC grant', () => {
    expect(migration).toContain('FROM PUBLIC');
    expect(migration).toContain('DAILY6_SCHEDULER_CLAIM_FUNCTION_OWNER_NOT_FOUND');
    expect(migration).toContain('DAILY6_SCHEDULER_CLAIM_FUNCTION_OWNER_UNTRUSTED');
    expect(migration).toContain('GRANT USAGE ON SCHEMA lead_finder_internal TO %I');
    expect(migration).toContain('TO lead_finder_discovery_runtime');
    expect(integration).toContain('daily6_scheduler_claim_window_open');
    expect(integration).toContain('has_function_privilege');
    expect(integration).toContain('claimWindowMigration');
  });

  it('tests exact slot, start, and exclusive deadline boundaries plus an early real RPC claim', () => {
    for (const slot of ['09', '13', '16']) {
      expect(integration).toContain(`slot: '${slot}'`);
    }
    expect(integration).toContain('beforeScheduledAt');
    expect(integration).toContain('lastMicrosecondBeforeDeadline');
    expect(integration).toContain('atExclusiveDeadline');
    expect(integration).toContain('wrongMinuteScheduledAt');
    expect(integration).toContain('EARLY_WORKFLOW_CLAIM_REJECTED');
  });

  it('keeps terminalization integration on the latest claim contract', () => {
    expect(terminalizationIntegration).toContain('claimWindowMigration');
    expect(terminalizationIntegration).toContain('await primary.unsafe(claimWindowMigration)');
    expect(terminalizationIntegration).toContain("const retainedClaimNonce = await insertClaimed('16')");
    expect(terminalizationIntegration).toContain('assert.equal(claimResult[0]?.claimed, false)');
    expect(terminalizationIntegration).not.toContain('assert.equal(retainedClaim[0]?.claimed, true)');
  });
});
