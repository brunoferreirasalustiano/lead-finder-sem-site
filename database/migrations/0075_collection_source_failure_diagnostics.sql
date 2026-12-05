BEGIN;

ALTER TABLE public.collection_jobs
  ADD COLUMN IF NOT EXISTS failure_provider text,
  ADD COLUMN IF NOT EXISTS failure_stage text,
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS failure_http_status integer,
  ADD COLUMN IF NOT EXISTS failure_retryable boolean;

ALTER TABLE public.collection_jobs
  DROP CONSTRAINT IF EXISTS collection_jobs_failure_provider_check,
  DROP CONSTRAINT IF EXISTS collection_jobs_failure_stage_check,
  DROP CONSTRAINT IF EXISTS collection_jobs_failure_reason_check,
  DROP CONSTRAINT IF EXISTS collection_jobs_failure_http_status_check,
  DROP CONSTRAINT IF EXISTS collection_jobs_failure_diagnostic_complete_check;

ALTER TABLE public.collection_jobs
  ADD CONSTRAINT collection_jobs_failure_provider_check CHECK (
    failure_provider IS NULL OR failure_provider IN ('OVERPASS', 'TAVILY', 'CNPJ_WS', 'ENRICHMENT_HTTP', 'UNKNOWN')
  ),
  ADD CONSTRAINT collection_jobs_failure_stage_check CHECK (
    failure_stage IS NULL OR failure_stage IN (
      'COLLECTION_REQUEST', 'COLLECTION_RESPONSE', 'SEARCH_REQUEST', 'SEARCH_RESPONSE',
      'REGISTRY_REQUEST', 'REGISTRY_RESPONSE', 'ENRICHMENT_REQUEST', 'ENRICHMENT_RESPONSE', 'UNKNOWN'
    )
  ),
  ADD CONSTRAINT collection_jobs_failure_reason_check CHECK (
    failure_reason IS NULL OR failure_reason IN (
      'HTTP_STATUS_UNEXPECTED', 'INVALID_JSON', 'SCHEMA_MISMATCH', 'REQUIRED_FIELD_MISSING',
      'CNPJ_MISMATCH', 'EMPTY_RESULT', 'TIMEOUT', 'NETWORK_ERROR', 'RATE_LIMITED', 'UNKNOWN'
    )
  ),
  ADD CONSTRAINT collection_jobs_failure_http_status_check CHECK (
    failure_http_status IS NULL OR failure_http_status BETWEEN 100 AND 599
  ),
  ADD CONSTRAINT collection_jobs_failure_diagnostic_complete_check CHECK (
    (failure_provider IS NULL AND failure_stage IS NULL AND failure_reason IS NULL
      AND failure_http_status IS NULL AND failure_retryable IS NULL)
    OR (failure_provider IS NOT NULL AND failure_stage IS NOT NULL
      AND failure_reason IS NOT NULL AND failure_retryable IS NOT NULL)
  );

COMMENT ON COLUMN public.collection_jobs.failure_provider IS
  'Closed provider identifier for sanitized collection failure diagnosis; never a raw provider payload. Historical rows remain NULL because their source details were not captured and are not backfilled.';
COMMENT ON COLUMN public.collection_jobs.failure_stage IS
  'Closed pipeline stage for sanitized collection failure diagnosis.';
COMMENT ON COLUMN public.collection_jobs.failure_reason IS
  'Closed reason code for sanitized collection failure diagnosis.';
COMMENT ON COLUMN public.collection_jobs.failure_http_status IS
  'HTTP status only; no response body or headers are persisted.';
COMMENT ON COLUMN public.collection_jobs.failure_retryable IS
  'Diagnostic classification only; does not authorize a collection retry.';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_discovery_runtime') THEN
    EXECUTE 'GRANT UPDATE (failure_provider, failure_stage, failure_reason, failure_http_status, failure_retryable) ON TABLE public.collection_jobs TO lead_finder_discovery_runtime';
  END IF;
END
$$;

COMMIT;
