BEGIN;

-- Migration 0018 intentionally gives service_role limited default privileges
-- for new public tables. Reassert the narrower contract for this sensitive
-- suppression ledger after the full migration chain and ACL reconciliation.
-- Writes remain available only through the SECURITY DEFINER RPCs from 0048.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'REVOKE ALL ON TABLE public.email_precontact_delivery_suppressions FROM service_role';
  END IF;
END
$$;

COMMIT;
