-- 0027 — Totaux d'utilisation pour Business OS (tableau de bord du propriétaire).
--
-- Lecture seule et uniquement des nombres : aucun nom, aucune adresse, aucun
-- montant, aucune donnée de client ou de patient. Chaque ticket signé ne sert
-- qu'une fois : son identifiant est consommé dans la même transaction.
-- Migration additive ; le script l'exécute dans une seule transaction.

CREATE TABLE app_private.partner_tickets (
  ticket_hash text PRIMARY KEY CHECK (ticket_hash ~ '^[0-9a-f]{64}$'),
  used_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON app_private.partner_tickets FROM PUBLIC;
CREATE INDEX partner_tickets_used_idx ON app_private.partner_tickets (used_at);

CREATE FUNCTION public.partner_usage_summary(p_ticket_hash text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_result jsonb;
BEGIN
  DELETE FROM app_private.partner_tickets WHERE used_at < now() - interval '1 day';
  INSERT INTO app_private.partner_tickets (ticket_hash) VALUES (p_ticket_hash) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partner ticket already used' USING ERRCODE = '42501';
  END IF;

  WITH pros AS (
    SELECT u.id, public.try_iso_date(left(u.created_at::text, 10)) AS created_on
      FROM public.users u
     WHERE u.profile_type = 'professional' AND u.account_closed_at IS NULL
  ), spaces AS (
    SELECT CASE WHEN o.sector = 'health' THEN 'paramedical'
                WHEN o.sector IN ('field_services', 'artisan') THEN 'field'
                ELSE 'generic' END AS kind
      FROM public.organizations o
     WHERE EXISTS (SELECT 1 FROM public.users u WHERE u.organization_id = o.id
                    AND u.profile_type = 'professional' AND u.account_closed_at IS NULL)
  ), documents AS (
    SELECT i.type FROM public.invoices i
     WHERE public.try_iso_date(left(i.created_at::text, 10)) >= current_date - 30
  )
  SELECT jsonb_build_object(
    'professionals', (SELECT count(*) FROM pros),
    'newProfessionals7d', (SELECT count(*) FROM pros WHERE created_on >= current_date - 7),
    'newProfessionals30d', (SELECT count(*) FROM pros WHERE created_on >= current_date - 30),
    'activeProfessionals30d', (SELECT count(DISTINCT p.id) FROM pros p
        JOIN public.user_identities i ON i.app_user_id = p.id AND i.provider = 'neon'
        JOIN neon_auth.session s ON s."userId"::text = i.provider_user_id
       WHERE s."updatedAt" >= now() - interval '30 days'),
    'genericWorkspaces', (SELECT count(*) FROM spaces WHERE kind = 'generic'),
    'fieldWorkspaces', (SELECT count(*) FROM spaces WHERE kind = 'field'),
    'paramedicalWorkspaces', (SELECT count(*) FROM spaces WHERE kind = 'paramedical'),
    'quotes30d', (SELECT count(*) FROM documents WHERE type = 'quote'),
    'invoices30d', (SELECT count(*) FROM documents WHERE type = 'invoice')
  ) INTO v_result;
  RETURN v_result;
END
$$;
REVOKE ALL ON FUNCTION public.partner_usage_summary(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partner_usage_summary(text) TO monservice_runtime;
