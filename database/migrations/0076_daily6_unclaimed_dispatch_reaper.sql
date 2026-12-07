BEGIN;

ALTER TABLE public.daily6_scheduler_dispatches
  DROP CONSTRAINT IF EXISTS daily6_scheduler_dispatches_error_class_check;

ALTER TABLE public.daily6_scheduler_dispatches
  ADD CONSTRAINT daily6_scheduler_dispatches_error_class_check
  CHECK (error_class IS NULL OR error_class IN (
    'HML_CONFIGURATION_REJECTED',
    'GITHUB_AUTH_REJECTED',
    'GITHUB_REQUEST_REJECTED',
    'GITHUB_UNAVAILABLE',
    'GITHUB_AMBIGUOUS',
    'LEDGER_UPDATE_FAILED',
    'DISPATCH_OUTCOME_NOT_RECORDED_BY_DEADLINE',
    'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE'
  ));

-- The table grows with scheduler history. Keep reconciliation bounded to
-- unclaimed rows while preserving the slot-specific deadline and margin.
CREATE INDEX IF NOT EXISTS daily6_scheduler_dispatches_unclaimed_scheduled_at_idx
  ON public.daily6_scheduler_dispatches (scheduled_at)
  WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED');

-- Keep the database claim gate aligned with the scheduler's natural-slot
-- deadline. The JavaScript gate is useful for orchestration, but this RPC is
-- the final authority for a workflow claim and must reject late starts too.
-- The exclusive next-second boundary matches the scheduler's inclusive
-- HH:MM:SS comparison without allowing a later second.
CREATE OR REPLACE FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(
  p_request_identity text,
  p_dispatch_nonce uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  updated_count integer;
BEGIN
  UPDATE public.daily6_scheduler_dispatches AS dispatch
     SET status = 'WORKFLOW_CLAIMED'
   WHERE dispatch.request_identity = p_request_identity
     AND dispatch.dispatch_nonce = p_dispatch_nonce
     AND dispatch.status IN ('CLAIMED', 'DISPATCH_ACCEPTED')
     AND split_part(dispatch.request_identity, '|', 2) IN ('09', '13', '16')
     AND to_char(
       dispatch.scheduled_at AT TIME ZONE 'America/Sao_Paulo',
       'YYYY-MM-DD'
     ) = split_part(dispatch.request_identity, '|', 1)
     AND to_char(
       dispatch.scheduled_at AT TIME ZONE 'America/Sao_Paulo',
       'HH24:MI'
     ) = split_part(dispatch.request_identity, '|', 2) || ':07'
     AND clock_timestamp() < (
       (
         (dispatch.scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date
         + CASE split_part(dispatch.request_identity, '|', 2)
             WHEN '09' THEN TIME '13:00:01'
             WHEN '13' THEN TIME '15:00:01'
             WHEN '16' THEN TIME '20:00:01'
           END
       ) AT TIME ZONE 'America/Sao_Paulo'
     );
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END
$$;

REVOKE ALL ON FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(text, uuid)
  FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_discovery_runtime') THEN
    GRANT USAGE ON SCHEMA lead_finder_internal TO lead_finder_discovery_runtime;
    GRANT EXECUTE ON FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(text, uuid)
      TO lead_finder_discovery_runtime;
  END IF;
END
$$;

-- GitHub HTTP 204 confirms only that a dispatch was accepted. It does not
-- prove that a runner started or claimed the ledger. A CLAIMED row can also
-- mean the dispatch outcome was not durably recorded. After the slot-specific
-- deadline, terminalize either unclaimed state with a distinct reason; never
-- retry, catch up, or read contact/business data.
CREATE OR REPLACE FUNCTION public.reap_daily6_unclaimed_dispatches()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  reaped_count integer;
BEGIN
  UPDATE public.daily6_scheduler_dispatches
     SET status = 'WORKFLOW_FAILED',
         error_class = CASE status
           WHEN 'CLAIMED' THEN 'DISPATCH_OUTCOME_NOT_RECORDED_BY_DEADLINE'
           ELSE 'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE'
         END,
         updated_at = clock_timestamp()
   WHERE status IN ('CLAIMED', 'DISPATCH_ACCEPTED')
     AND split_part(request_identity, '|', 2) IN ('09', '13', '16')
     AND to_char(
       scheduled_at AT TIME ZONE 'America/Sao_Paulo',
       'YYYY-MM-DD'
     ) = split_part(request_identity, '|', 1)
     AND to_char(
       scheduled_at AT TIME ZONE 'America/Sao_Paulo',
       'HH24:MI'
     ) = split_part(request_identity, '|', 2) || ':07'
     AND clock_timestamp() >= (
       (
         (scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date
         + CASE split_part(request_identity, '|', 2)
             WHEN '09' THEN TIME '13:10'
             WHEN '13' THEN TIME '15:10'
             WHEN '16' THEN TIME '20:10'
             ELSE TIME '23:59:59.999999'
           END
       ) AT TIME ZONE 'America/Sao_Paulo'
     );

  GET DIAGNOSTICS reaped_count = ROW_COUNT;
  RETURN reaped_count;
END
$$;

REVOKE ALL ON FUNCTION public.reap_daily6_unclaimed_dispatches() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE ON SCHEMA public TO service_role;
    GRANT EXECUTE ON FUNCTION public.reap_daily6_unclaimed_dispatches() TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.reap_daily6_unclaimed_dispatches() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.reap_daily6_unclaimed_dispatches() FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_api_runtime') THEN
    REVOKE ALL ON FUNCTION public.reap_daily6_unclaimed_dispatches() FROM lead_finder_api_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_discovery_runtime') THEN
    REVOKE ALL ON FUNCTION public.reap_daily6_unclaimed_dispatches() FROM lead_finder_discovery_runtime;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
