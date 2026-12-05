import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migration = (await readFile(new URL('../../../database/migrations/0075_collection_source_failure_diagnostics.sql', import.meta.url), 'utf8')).replace(/\r\n/gu, '\n');
const hmlAcl = (await readFile(new URL('../../../database/security/create_lead_finder_discovery_runtime_hml.sql', import.meta.url), 'utf8')).replace(/\r\n/gu, '\n');

describe('collection source failure diagnostic persistence boundary', () => {
  it('persists only closed metadata columns and is safe to reapply', () => {
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS failure_provider text');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS failure_stage text');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS failure_reason text');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS failure_http_status integer');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS failure_retryable boolean');
    expect(migration).toContain("'HTTP_STATUS_UNEXPECTED'");
    expect(migration).toContain("'INVALID_JSON'");
    expect(migration).toContain("'SCHEMA_MISMATCH'");
    expect(migration).toContain("'REQUIRED_FIELD_MISSING'");
    expect(migration).toContain("'CNPJ_MISMATCH'");
    expect(migration).toContain("'EMPTY_RESULT'");
    expect(migration).toContain("'TIMEOUT'");
    expect(migration).toContain("'NETWORK_ERROR'");
    expect(migration).toContain('DROP CONSTRAINT IF EXISTS collection_jobs_failure_diagnostic_complete_check');
    expect(migration).toContain('collection_jobs_failure_diagnostic_complete_check CHECK');
    expect(migration).not.toMatch(/ADD COLUMN[^;]*(?:payload|email|phone|address|body|jsonb)/iu);
    expect(migration).toContain('Historical rows remain NULL');
    expect(migration).not.toMatch(/UPDATE\s+public\.collection_jobs\s+SET/iu);
  });

  it('grants only the five diagnostic column updates to the dedicated discovery runtime', () => {
    const grants = `${migration}\n${hmlAcl}`;
    expect(grants).toMatch(/GRANT UPDATE \(failure_provider, failure_stage, failure_reason, failure_http_status, failure_retryable\) ON TABLE public\.collection_jobs TO lead_finder_discovery_runtime/iu);
    expect(grants).not.toMatch(/GRANT UPDATE ON TABLE public\.collection_jobs/iu);
    expect(hmlAcl).toMatch(/GRANT UPDATE \(status,error,lease_token,lease_expires_at,attempt_count,updated_at,[\s\S]*?failure_retryable\)/u);
  });
});
