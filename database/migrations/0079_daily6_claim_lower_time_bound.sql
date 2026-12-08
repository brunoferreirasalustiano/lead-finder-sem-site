BEGIN;

-- Keep the temporal policy independently testable with a supplied clock while
-- keeping the mutating claim RPC bound to PostgreSQL's real clock_timestamp().
CREATE OR REPLACE FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(
  p_slot text,
  p_scheduled_at timestamptz,
  p_now timestamptz
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT COALESCE(
    p_slot IN ('09', '13', '16')
    AND p_scheduled_at IS NOT NULL
    AND p_now IS NOT NULL
    AND to_char(
      p_scheduled_at AT TIME ZONE 'America/Sao_Paulo',
      'HH24:MI'
    ) = p_slot || ':07'
    AND p_now >= p_scheduled_at
    AND p_now < (
      (
        (p_scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date
        + CASE p_slot
            WHEN '09' THEN TIME '13:00:01'
            WHEN '13' THEN TIME '15:00:01'
            WHEN '16' THEN TIME '20:00:01'
          END
      ) AT TIME ZONE 'America/Sao_Paulo'
    ),
    false
  )
$$;

REVOKE ALL ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(
  text,
  timestamptz,
  timestamptz
) FROM PUBLIC;

DO $$
DECLARE
  claim_owner name;
  role_name text;
BEGIN
  SELECT owner_role.rolname
    INTO claim_owner
    FROM pg_catalog.pg_proc AS claim_function
    JOIN pg_catalog.pg_namespace AS claim_schema
      ON claim_schema.oid = claim_function.pronamespace
    JOIN pg_catalog.pg_roles AS owner_role
      ON owner_role.oid = claim_function.proowner
   WHERE claim_schema.nspname = 'lead_finder_internal'
     AND claim_function.proname = 'claim_daily6_scheduler_dispatch'
     AND claim_function.pronargs = 2
     AND claim_function.proargtypes[0] = 'text'::pg_catalog.regtype::oid
     AND claim_function.proargtypes[1] = 'uuid'::pg_catalog.regtype::oid;

  IF claim_owner IS NULL THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_CLAIM_FUNCTION_OWNER_NOT_FOUND';
  END IF;

  IF claim_owner IN (
    'anon',
    'authenticated',
    'lead_finder_api_runtime',
    'lead_finder_discovery_runtime',
    'service_role'
  ) THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_CLAIM_FUNCTION_OWNER_UNTRUSTED';
  END IF;

  FOREACH role_name IN ARRAY ARRAY[
    'anon',
    'authenticated',
    'lead_finder_api_runtime',
    'lead_finder_discovery_runtime',
    'service_role'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(text, timestamptz, timestamptz) FROM %I',
        role_name
      );
    END IF;
  END LOOP;

  EXECUTE format(
    'GRANT USAGE ON SCHEMA lead_finder_internal TO %I',
    claim_owner
  );
  EXECUTE format(
    'GRANT EXECUTE ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(text, timestamptz, timestamptz) TO %I',
    claim_owner
  );
END
$$;

-- PostgreSQL remains the final authority: an accepted dispatch cannot be
-- claimed before its exact scheduled instant or after its existing deadline.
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
  locked_request_identity text;
BEGIN
  -- Acquire the row lock before evaluating clock_timestamp(). A request may
  -- wait here; the window check below therefore observes time after that wait.
  SELECT dispatch.request_identity
    INTO locked_request_identity
    FROM public.daily6_scheduler_dispatches AS dispatch
   WHERE dispatch.request_identity = p_request_identity
     AND dispatch.dispatch_nonce = p_dispatch_nonce
     AND dispatch.status IN ('CLAIMED', 'DISPATCH_ACCEPTED')
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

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
     AND lead_finder_internal.daily6_scheduler_claim_window_open(
       split_part(dispatch.request_identity, '|', 2),
       dispatch.scheduled_at,
       clock_timestamp()
     );
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END
$$;

REVOKE ALL ON FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(text, uuid)
  FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'lead_finder_discovery_runtime') THEN
    GRANT USAGE ON SCHEMA lead_finder_internal TO lead_finder_discovery_runtime;
    GRANT EXECUTE ON FUNCTION lead_finder_internal.claim_daily6_scheduler_dispatch(text, uuid)
      TO lead_finder_discovery_runtime;
  END IF;
END
$$;

COMMIT;
