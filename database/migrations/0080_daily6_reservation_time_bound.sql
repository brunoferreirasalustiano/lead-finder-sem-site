BEGIN;

-- Keep reservation admission inside the same PostgreSQL-owned slot window as
-- workflow claims. Existing identities remain idempotent outside that window.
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

  -- This check occurs after the advisory/identity locks. The post-insert
  -- checks below cover waits on the global fence's unique index as well.
  IF NOT lead_finder_internal.daily6_scheduler_claim_window_open(
    split_part(p_request_identity, '|', 2),
    p_scheduled_at,
    clock_timestamp()
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW';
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

    IF NOT lead_finder_internal.daily6_scheduler_claim_window_open(
      split_part(p_request_identity, '|', 2),
      p_scheduled_at,
      clock_timestamp()
    ) THEN
      RAISE EXCEPTION USING
        ERRCODE = 'P0001',
        MESSAGE = 'DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW';
    END IF;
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

      IF NOT lead_finder_internal.daily6_scheduler_claim_window_open(
        split_part(p_request_identity, '|', 2),
        p_scheduled_at,
        clock_timestamp()
      ) THEN
        RAISE EXCEPTION USING
          ERRCODE = 'P0001',
          MESSAGE = 'DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW';
      END IF;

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

REVOKE ALL ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(
  text,
  timestamptz,
  timestamptz
) FROM PUBLIC;

DO $$
DECLARE
  reservation_owner name;
  role_name text;
BEGIN
  SELECT owner_role.rolname
    INTO reservation_owner
    FROM pg_catalog.pg_proc AS reservation_function
    JOIN pg_catalog.pg_namespace AS reservation_schema
      ON reservation_schema.oid = reservation_function.pronamespace
    JOIN pg_catalog.pg_roles AS owner_role
      ON owner_role.oid = reservation_function.proowner
   WHERE reservation_schema.nspname = 'public'
     AND reservation_function.proname = 'reserve_daily6_scheduler_dispatch'
     AND reservation_function.pronargs = 4
     AND reservation_function.proargtypes[0] = 'text'::pg_catalog.regtype::oid
     AND reservation_function.proargtypes[1] = 'uuid'::pg_catalog.regtype::oid
     AND reservation_function.proargtypes[2] = 'uuid'::pg_catalog.regtype::oid
     AND reservation_function.proargtypes[3] = 'timestamptz'::pg_catalog.regtype::oid;

  IF reservation_owner IS NULL THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_RESERVATION_FUNCTION_OWNER_NOT_FOUND';
  END IF;

  IF reservation_owner IN (
    'anon',
    'authenticated',
    'lead_finder_api_runtime',
    'lead_finder_discovery_runtime',
    'service_role'
  ) THEN
    RAISE EXCEPTION 'DAILY6_SCHEDULER_RESERVATION_FUNCTION_OWNER_UNTRUSTED';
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
    reservation_owner
  );
  EXECUTE format(
    'GRANT EXECUTE ON FUNCTION lead_finder_internal.daily6_scheduler_claim_window_open(text, timestamptz, timestamptz) TO %I',
    reservation_owner
  );
END
$$;

REVOKE ALL ON FUNCTION public.reserve_daily6_scheduler_dispatch(text, uuid, uuid, timestamptz)
  FROM PUBLIC;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY[
    'anon',
    'authenticated',
    'lead_finder_api_runtime',
    'lead_finder_discovery_runtime'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION public.reserve_daily6_scheduler_dispatch(text, uuid, uuid, timestamptz) FROM %I',
        role_name
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.reserve_daily6_scheduler_dispatch(text, uuid, uuid, timestamptz)
      TO service_role;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
