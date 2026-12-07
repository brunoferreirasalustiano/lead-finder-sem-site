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
    'WORKFLOW_CLAIM_NOT_OBSERVED_BY_DEADLINE',
    'GLOBAL_EXECUTION_FENCE_BUSY'
  ));

-- Preserve pre-existing ambiguity rather than choosing a row or clearing a
-- lease to make the new global uniqueness constraint install successfully.
DO $$
DECLARE
  active_dispatch_count bigint;
BEGIN
  SELECT count(*)
    INTO active_dispatch_count
    FROM public.daily6_scheduler_dispatches
   WHERE status IN (
     'CLAIMED',
     'DISPATCH_ACCEPTED',
     'DISPATCH_AMBIGUOUS',
     'WORKFLOW_CLAIMED'
   );

  IF active_dispatch_count > 1 THEN
    RAISE EXCEPTION 'DAILY6_GLOBAL_EXECUTION_FENCE_PREEXISTING_CONFLICT';
  END IF;
END
$$;

-- A constant key creates one global fence across identities and dates. Any
-- unresolved/ambiguous dispatch intentionally blocks future slots.
CREATE UNIQUE INDEX IF NOT EXISTS daily6_scheduler_dispatches_global_active_uidx
  ON public.daily6_scheduler_dispatches ((1))
  WHERE status IN (
    'CLAIMED',
    'DISPATCH_ACCEPTED',
    'DISPATCH_AMBIGUOUS',
    'WORKFLOW_CLAIMED'
  );

CREATE OR REPLACE FUNCTION lead_finder_internal.guard_daily6_scheduler_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  claim_authority boolean;
  failure_authority boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_DISPATCH_DELETE_FORBIDDEN';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.request_identity IS DISTINCT FROM OLD.request_identity
      OR NEW.correlation_id IS DISTINCT FROM OLD.correlation_id
      OR NEW.dispatch_nonce IS DISTINCT FROM OLD.dispatch_nonce
      OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at
      OR NEW.claimed_at IS DISTINCT FROM OLD.claimed_at THEN
      RAISE EXCEPTION 'DAILY6_SCHEDULER_IDENTITY_IMMUTABLE';
    END IF;

    IF NOT (
      (OLD.status = 'CLAIMED' AND NEW.status IN (
        'DISPATCH_ACCEPTED',
        'DISPATCH_REJECTED',
        'DISPATCH_AMBIGUOUS',
        'WORKFLOW_CLAIMED',
        'WORKFLOW_FAILED'
      ))
      OR (OLD.status = 'DISPATCH_ACCEPTED' AND NEW.status IN (
        'WORKFLOW_CLAIMED',
        'WORKFLOW_FAILED'
      ))
    ) THEN
      RAISE EXCEPTION 'DAILY6_SCHEDULER_INVALID_TRANSITION:%->%', OLD.status, NEW.status;
    END IF;

    -- The trigger is intentionally SECURITY INVOKER. SECURITY DEFINER claim
    -- and finalizer/reaper RPCs execute this guard with their own function
    -- owner as current_user; direct service-role DML cannot impersonate that
    -- authority with a caller-settable GUC.
    IF NEW.status = 'WORKFLOW_CLAIMED' THEN
      SELECT current_user::text NOT IN (
               'service_role',
               'lead_finder_api_runtime',
               'lead_finder_discovery_runtime'
             )
             AND function_record.proowner = (current_user::text)::pg_catalog.regrole::oid
        INTO claim_authority
        FROM pg_catalog.pg_proc AS function_record
        JOIN pg_catalog.pg_namespace AS function_schema
          ON function_schema.oid = function_record.pronamespace
       WHERE function_schema.nspname = 'lead_finder_internal'
         AND function_record.proname = 'claim_daily6_scheduler_dispatch'
         AND function_record.pronargs = 2
         AND function_record.proargtypes[0] = 'text'::pg_catalog.regtype::oid
         AND function_record.proargtypes[1] = 'uuid'::pg_catalog.regtype::oid;

      IF claim_authority IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'DAILY6_SCHEDULER_CLAIM_AUTHORITY_REQUIRED';
      END IF;
    END IF;

    IF NEW.status = 'WORKFLOW_FAILED' THEN
      SELECT pg_catalog.bool_or(
        current_user::text NOT IN (
          'service_role',
          'lead_finder_api_runtime',
          'lead_finder_discovery_runtime'
        )
        AND function_record.proowner = (current_user::text)::pg_catalog.regrole::oid
      )
        INTO failure_authority
        FROM pg_catalog.pg_proc AS function_record
        JOIN pg_catalog.pg_namespace AS function_schema
          ON function_schema.oid = function_record.pronamespace
       WHERE (
         function_schema.nspname = 'lead_finder_internal'
         AND function_record.proname = 'finalize_daily6_scheduler_dispatch'
         AND function_record.pronargs = 2
         AND function_record.proargtypes[0] = 'uuid'::pg_catalog.regtype::oid
         AND function_record.proargtypes[1] = 'text'::pg_catalog.regtype::oid
       ) OR (
         function_schema.nspname = 'public'
         AND function_record.proname = 'reap_daily6_unclaimed_dispatches'
         AND function_record.pronargs = 0
       );

      IF failure_authority IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'DAILY6_SCHEDULER_FAILURE_AUTHORITY_REQUIRED';
      END IF;
    END IF;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION lead_finder_internal.guard_daily6_scheduler_dispatch() FROM PUBLIC;

CREATE OR REPLACE FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(
  p_dispatch_nonce uuid,
  p_terminal_status text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  updated_count integer;
BEGIN
  IF p_terminal_status NOT IN ('WORKFLOW_SUCCEEDED', 'WORKFLOW_FAILED') THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_INVALID_TERMINAL_STATUS';
  END IF;

  UPDATE public.daily6_scheduler_dispatches
     SET status = p_terminal_status
   WHERE dispatch_nonce = p_dispatch_nonce
     AND (
       status IN ('CLAIMED', 'DISPATCH_ACCEPTED')
       AND p_terminal_status = 'WORKFLOW_FAILED'
     );
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END
$$;

REVOKE ALL ON FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid, text)
  FROM PUBLIC;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY[
    'anon',
    'authenticated',
    'lead_finder_api_runtime',
    'lead_finder_discovery_runtime',
    'service_role'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid, text) FROM %I',
        role_name
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lead_finder_discovery_runtime') THEN
    GRANT EXECUTE ON FUNCTION lead_finder_internal.finalize_daily6_scheduler_dispatch(uuid, text)
      TO lead_finder_discovery_runtime;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.reserve_daily6_scheduler_dispatch(
  p_request_identity text,
  p_correlation_id uuid,
  p_dispatch_nonce uuid,
  p_scheduled_at timestamptz
)
RETURNS TABLE (reservation_status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  conflict_constraint text;
BEGIN
  IF p_request_identity IS NULL
    OR p_request_identity !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}\|(09|13|16)\|campinas-sp\|daily6-v1$'
    OR p_correlation_id IS NULL
    OR p_dispatch_nonce IS NULL
    OR p_scheduled_at IS NULL THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_RESERVATION_INVALID';
  END IF;

  IF to_char(p_scheduled_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')
       <> split_part(p_request_identity, '|', 1)
    OR to_char(p_scheduled_at AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI')
       <> split_part(p_request_identity, '|', 2) || ':07' THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_RESERVATION_TIME_MISMATCH';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('lead_finder_daily6_global_dispatch_fence', 0)
  );

  PERFORM 1
    FROM public.daily6_scheduler_dispatches AS dispatch
   WHERE dispatch.request_identity = p_request_identity
   FOR UPDATE;

  IF FOUND THEN
    reservation_status := 'IDENTITY_ALREADY_EXISTS';
    RETURN NEXT;
    RETURN;
  END IF;

  BEGIN
    INSERT INTO public.daily6_scheduler_dispatches (
      request_identity,
      correlation_id,
      dispatch_nonce,
      scheduled_at,
      status
    ) VALUES (
      p_request_identity,
      p_correlation_id,
      p_dispatch_nonce,
      p_scheduled_at,
      'CLAIMED'
    );
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS conflict_constraint = CONSTRAINT_NAME;

    IF conflict_constraint = 'daily6_scheduler_dispatches_global_active_uidx' THEN
      INSERT INTO public.daily6_scheduler_dispatches (
        request_identity,
        correlation_id,
        dispatch_nonce,
        scheduled_at,
        status,
        error_class
      ) VALUES (
        p_request_identity,
        p_correlation_id,
        p_dispatch_nonce,
        p_scheduled_at,
        'DISPATCH_REJECTED',
        'GLOBAL_EXECUTION_FENCE_BUSY'
      );
      reservation_status := 'GLOBAL_EXECUTION_FENCE_BUSY';
      RETURN NEXT;
      RETURN;
    ELSIF conflict_constraint = 'daily6_scheduler_dispatches_request_identity_key' THEN
      reservation_status := 'IDENTITY_ALREADY_EXISTS';
      RETURN NEXT;
      RETURN;
    ELSE
      RAISE;
    END IF;
  END;

  reservation_status := 'CLAIMED';
  RETURN NEXT;
END
$$;

REVOKE ALL ON FUNCTION public.reserve_daily6_scheduler_dispatch(text, uuid, uuid, timestamptz)
  FROM PUBLIC;

DO $$
DECLARE
  role_name text;
BEGIN
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON TABLE public.daily6_scheduler_dispatches FROM PUBLIC;
  REVOKE INSERT (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status,
                 github_http_status, error_class, claimed_at, updated_at)
    ON TABLE public.daily6_scheduler_dispatches FROM PUBLIC;
  REVOKE UPDATE (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status,
                 github_http_status, error_class, claimed_at, updated_at)
    ON TABLE public.daily6_scheduler_dispatches FROM PUBLIC;

  FOREACH role_name IN ARRAY ARRAY[
    'anon',
    'authenticated',
    'lead_finder_api_runtime',
    'lead_finder_discovery_runtime',
    'service_role'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.daily6_scheduler_dispatches FROM %I',
        role_name
      );
      EXECUTE format(
        'REVOKE INSERT (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status, github_http_status, error_class, claimed_at, updated_at) ON TABLE public.daily6_scheduler_dispatches FROM %I',
        role_name
      );
      EXECUTE format(
        'REVOKE UPDATE (id, request_identity, correlation_id, dispatch_nonce, scheduled_at, status, github_http_status, error_class, claimed_at, updated_at) ON TABLE public.daily6_scheduler_dispatches FROM %I',
        role_name
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT UPDATE (status, github_http_status, error_class)
      ON TABLE public.daily6_scheduler_dispatches TO service_role;
  END IF;

  FOREACH role_name IN ARRAY ARRAY[
    'anon',
    'authenticated',
    'lead_finder_api_runtime',
    'lead_finder_discovery_runtime'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION public.reserve_daily6_scheduler_dispatch(text, uuid, uuid, timestamptz) FROM %I',
        role_name
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.reserve_daily6_scheduler_dispatch(text, uuid, uuid, timestamptz)
      TO service_role;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
