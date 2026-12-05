import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { collectionJobs, createDatabase, finishCollection } from '@lead-finder/database';
import type { SourceFailureDiagnostic } from '@lead-finder/shared';

const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl) throw new Error('DATABASE_URL is required');

const { db, close } = createDatabase(databaseUrl, { max: 1 });
const inspector = postgres(databaseUrl, { max: 1 });
const ids: string[] = [];
const lease = randomUUID();
const validDiagnostic: SourceFailureDiagnostic = {
  provider: 'CNPJ_WS',
  failureStage: 'REGISTRY_RESPONSE',
  failureReason: 'CNPJ_MISMATCH',
  httpStatus: 200,
  retryable: false,
};

const insertProcessingJob = async (id: string, diagnostic?: SourceFailureDiagnostic) => {
  ids.push(id);
  await db.insert(collectionJobs).values({
    id,
    requestMode: 'LEGACY',
    payload: { synthetic: true },
    status: 'PROCESSING',
    leaseToken: lease,
    ...(diagnostic === undefined ? {} : {
      failureProvider: diagnostic.provider,
      failureStage: diagnostic.failureStage,
      failureReason: diagnostic.failureReason,
      failureHttpStatus: diagnostic.httpStatus ?? null,
      failureRetryable: diagnostic.retryable,
    }),
  });
};

try {
  const validId = randomUUID();
  await insertProcessingJob(validId);
  await finishCollection(db, validId, 'INVALID_SOURCE_RESPONSE', lease, validDiagnostic);
  const validRows = await inspector<{
    status: string; error: string | null; failure_provider: string | null; failure_stage: string | null;
    failure_reason: string | null; failure_http_status: number | null; failure_retryable: boolean | null;
  }[]>`
    SELECT status,error,failure_provider,failure_stage,failure_reason,failure_http_status,failure_retryable
    FROM public.collection_jobs WHERE id=${validId}::uuid`;
  assert.equal(validRows.length, 1);
  assert.deepEqual(validRows[0], {
    status: 'FAILED',
    error: 'INVALID_SOURCE_RESPONSE',
    failure_provider: 'CNPJ_WS',
    failure_stage: 'REGISTRY_RESPONSE',
    failure_reason: 'CNPJ_MISMATCH',
    failure_http_status: 200,
    failure_retryable: false,
  });

  const invalidId = randomUUID();
  await insertProcessingJob(invalidId);
  const untrustedDiagnostic = {
    ...validDiagnostic,
    rawBody: 'private@example.invalid and private address',
  } as unknown as SourceFailureDiagnostic;
  await finishCollection(db, invalidId, 'private@example.invalid:raw error details', lease, untrustedDiagnostic);
  const invalidRows = await inspector<{
    error: string | null; failure_provider: string | null; failure_stage: string | null;
    failure_reason: string | null; failure_http_status: number | null; failure_retryable: boolean | null;
  }[]>`
    SELECT error,failure_provider,failure_stage,failure_reason,failure_http_status,failure_retryable
    FROM public.collection_jobs WHERE id=${invalidId}::uuid`;
  assert.deepEqual(invalidRows[0], {
    error: 'COLLECTION_FAILED',
    failure_provider: 'UNKNOWN',
    failure_stage: 'UNKNOWN',
    failure_reason: 'UNKNOWN',
    failure_http_status: null,
    failure_retryable: false,
  });
  assert.equal(JSON.stringify(invalidRows).includes('private'), false);

  const clearId = randomUUID();
  await insertProcessingJob(clearId, validDiagnostic);
  await finishCollection(db, clearId, undefined, lease);
  const clearedRows = await inspector<{
    status: string; error: string | null; failure_provider: string | null; failure_stage: string | null;
    failure_reason: string | null; failure_http_status: number | null; failure_retryable: boolean | null;
  }[]>`
    SELECT status,error,failure_provider,failure_stage,failure_reason,failure_http_status,failure_retryable
    FROM public.collection_jobs WHERE id=${clearId}::uuid`;
  assert.deepEqual(clearedRows[0], {
    status: 'COMPLETED',
    error: null,
    failure_provider: null,
    failure_stage: null,
    failure_reason: null,
    failure_http_status: null,
    failure_retryable: null,
  });

  console.log(JSON.stringify({ result: 'COLLECTION_SOURCE_DIAGNOSTICS_PASS', syntheticRows: ids.length, providerCalls: 0, gmailCalls: 0 }));
} finally {
  for (const id of ids) await inspector`DELETE FROM public.collection_jobs WHERE id=${id}::uuid`;
  await inspector.end();
  await close();
}
