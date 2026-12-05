import assert from 'node:assert/strict';
import postgres from 'postgres';

const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const sql = postgres(databaseUrl, { max: 1 });
const roleName = 'lead_finder_discovery_runtime';
const diagnosticColumns = [
  'failure_provider',
  'failure_stage',
  'failure_reason',
  'failure_http_status',
  'failure_retryable',
] as const;

try {
  const role = await sql<{ exists: boolean }[]>`
    SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=${roleName}) AS exists`;
  assert.equal(role[0]?.exists, true, 'HML discovery runtime must be provisioned before ACL checks');

  const tableUpdate = await sql<{ allowed: boolean }[]>`
    SELECT has_table_privilege(${roleName}, 'public.collection_jobs', 'UPDATE') AS allowed`;
  assert.equal(tableUpdate[0]?.allowed, false, 'runtime must not have table-wide UPDATE');

  for (const column of diagnosticColumns) {
    const rows = await sql<{ allowed: boolean }[]>`
      SELECT has_column_privilege(${roleName}, 'public.collection_jobs', ${column}, 'UPDATE') AS allowed`;
    assert.equal(rows[0]?.allowed, true, `runtime needs UPDATE on ${column}`);
  }

  const unrelated = await sql<{ payload: boolean; identity: boolean }[]>`
    SELECT
      has_column_privilege(${roleName}, 'public.collection_jobs', 'payload', 'UPDATE') AS payload,
      has_column_privilege(${roleName}, 'public.collection_jobs', 'request_identity', 'UPDATE') AS identity`;
  assert.deepEqual(unrelated[0], { payload: false, identity: false });

  const rls = await sql<{ enabled: boolean }[]>`
    SELECT relrowsecurity AS enabled FROM pg_class WHERE oid='public.collection_jobs'::regclass`;
  assert.equal(rls[0]?.enabled, true, 'collection_jobs RLS remains enabled');
  console.log(JSON.stringify({ result: 'COLLECTION_SOURCE_DIAGNOSTICS_ACL_PASS', tableWideUpdate: false, diagnosticColumns: diagnosticColumns.length }));
} finally {
  await sql.end();
}
