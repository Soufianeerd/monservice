-- 0026 — Verrou V1 : aucun accès client ou patient, y compris dans la base.
--
-- L'application ferme déjà les espaces clients (CLIENT_ACCESS_ENABLED). Cette
-- migration ajoute la même règle dans PostgreSQL : même si une page ou une API
-- oubliait la vérification, un compte `client` ne lit ni n'écrit aucune ligne
-- métier. Le code et les données des portails sont conservés pour la version
-- suivante : il suffira de passer le réglage à `true` (rôle propriétaire).
--
-- Point unique : toutes les tables métier portent déjà une politique
-- restrictive fondée sur current_account_is_active(). Migration additive ; le
-- script l'exécute dans une seule transaction.

CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

CREATE TABLE app_private.platform_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  client_access_open boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON app_private.platform_settings FROM PUBLIC;
INSERT INTO app_private.platform_settings DEFAULT VALUES;

-- Réglage absent ou illisible : fermé.
CREATE FUNCTION public.client_access_is_open() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app_private
AS $$ SELECT coalesce((SELECT client_access_open FROM app_private.platform_settings WHERE singleton), false) $$;
REVOKE ALL ON FUNCTION public.client_access_is_open() FROM PUBLIC;

-- Ancienne définition de current_account_is_active(), sans la règle V1. Sert
-- seulement à lire sa propre ligne `users` (redirection vers /acces-clients).
CREATE FUNCTION public.current_account_is_open() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = public.current_app_user_id()::text
      AND u.account_closed_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.organization_member_removals m
        WHERE m.user_id = u.id AND m.organization_id = u.organization_id
      )
  );
$$;
REVOKE ALL ON FUNCTION public.current_account_is_open() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_account_is_open() TO monservice_runtime;

CREATE OR REPLACE FUNCTION public.current_account_is_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = public.current_app_user_id()::text
      AND u.account_closed_at IS NULL
      AND (u.profile_type = 'professional' OR public.client_access_is_open())
      AND NOT EXISTS (
        SELECT 1 FROM public.organization_member_removals m
        WHERE m.user_id = u.id AND m.organization_id = u.organization_id
      )
  );
$$;

-- Lecture de sa propre ligne conservée ; toute écriture reste soumise au verrou.
ALTER POLICY account_active_required ON public.users
  USING (public.current_account_is_active() OR (id = public.current_app_user_id() AND public.current_account_is_open()))
  WITH CHECK (public.current_account_is_active());

-- Fonctions SECURITY DEFINER des portails : elles contournent RLS, leur
-- condition d'accès porte donc la même règle.
CREATE OR REPLACE FUNCTION public.has_current_portal_access(p_org text, p_patient text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$ SELECT public.current_account_is_active() AND public.current_profile_type()='client' AND EXISTS(SELECT 1 FROM public.patient_portal_access WHERE user_id=public.current_app_user_id() AND organization_id=p_org AND patient_id=p_patient AND is_active) $$;

CREATE OR REPLACE FUNCTION public.is_current_billing_recipient(p_invoice_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$ SELECT public.current_account_is_active() AND public.current_profile_type()='client' AND EXISTS(
  SELECT 1 FROM public.invoices i WHERE i.id=p_invoice_id AND
  (i.recipient_user_id=public.current_app_user_id() OR EXISTS(SELECT 1 FROM public.clients c WHERE c.id=i.client_id AND c.organization_id=i.organization_id AND c.user_id=public.current_app_user_id()))) $$;

-- Aucun compte client créé par l'application tant que l'accès est fermé.
-- session_user désigne le rôle réellement connecté, même dans une fonction
-- SECURITY DEFINER : les imports et jeux d'essai du propriétaire passent.
CREATE FUNCTION public.enforce_client_account_creation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
BEGIN
  IF session_user = 'monservice_runtime' AND NEW.profile_type IS DISTINCT FROM 'professional'
     AND (TG_OP = 'INSERT' OR OLD.profile_type IS DISTINCT FROM NEW.profile_type)
     AND NOT public.client_access_is_open() THEN
    RAISE EXCEPTION 'Client access is closed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.enforce_client_account_creation() FROM PUBLIC;
CREATE TRIGGER enforce_client_account_creation BEFORE INSERT OR UPDATE OF profile_type ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_client_account_creation();
