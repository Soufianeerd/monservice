-- 0030 — Forfaits et carnets de séances.
--
-- Un forfait appartient à un patient. Le nombre de séances utilisées n'est
-- jamais stocké : il se compte sur les rendez-vous décomptés (plus celles
-- faites avant MonService), il ne peut donc pas se désynchroniser. Annuler un
-- rendez-vous rend la séance. Données administratives uniquement, aucun
-- élément du dossier. Migration additive ; le script l'exécute dans une seule
-- transaction.

CREATE TABLE public.session_packages (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id),
  patient_id text NOT NULL,
  label text NOT NULL,
  total_sessions integer NOT NULL,
  already_used integer NOT NULL DEFAULT 0,
  invoice_id text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT session_packages_label_check CHECK (char_length(btrim(label)) BETWEEN 1 AND 120),
  CONSTRAINT session_packages_total_check CHECK (total_sessions BETWEEN 1 AND 200),
  CONSTRAINT session_packages_already_used_check CHECK (already_used >= 0 AND already_used < total_sessions),
  CONSTRAINT session_packages_status_check CHECK (status IN ('active', 'closed')),
  CONSTRAINT session_packages_patient_fk FOREIGN KEY (patient_id, organization_id) REFERENCES public.patient_profiles (id, organization_id),
  CONSTRAINT session_packages_invoice_fk FOREIGN KEY (invoice_id, organization_id) REFERENCES public.invoices (id, organization_id) ON DELETE SET NULL (invoice_id)
);
CREATE INDEX session_packages_org_patient_idx ON public.session_packages (organization_id, patient_id);
CREATE UNIQUE INDEX session_packages_id_org_patient_unique ON public.session_packages (id, organization_id, patient_id);

ALTER TABLE public.session_packages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_packages FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.session_packages TO monservice_runtime;
CREATE POLICY "account_active_required" ON public.session_packages AS RESTRICTIVE FOR ALL TO monservice_runtime
  USING (current_account_is_active()) WITH CHECK (current_account_is_active());
CREATE POLICY "session_packages_professional_all" ON public.session_packages AS PERMISSIVE FOR ALL TO monservice_runtime
  USING (current_profile_type() = 'professional' AND organization_id = current_organization_id())
  WITH CHECK (current_profile_type() = 'professional' AND organization_id = current_organization_id());
CREATE TRIGGER runtime_immutable_fields BEFORE UPDATE ON public.session_packages
  FOR EACH ROW EXECUTE FUNCTION public.protect_runtime_fields();

-- Séance décomptée : même patient et même organisation que le forfait.
ALTER TABLE public.appointments ADD COLUMN package_id text;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_package_fk
  FOREIGN KEY (package_id, organization_id, patient_id) REFERENCES public.session_packages (id, organization_id, patient_id);
CREATE INDEX appointments_package_idx ON public.appointments (organization_id, package_id) WHERE package_id IS NOT NULL;

-- Jamais plus de séances que le forfait n'en contient, même si deux écrans
-- décomptent la dernière au même moment (verrou sur le forfait).
CREATE FUNCTION public.enforce_session_package_balance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_package public.session_packages;
  v_used integer;
BEGIN
  IF NEW.package_id IS NULL OR NEW.status = 'cancelled' OR (TG_OP = 'UPDATE' AND NEW.package_id IS NOT DISTINCT FROM OLD.package_id) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_package FROM public.session_packages
   WHERE id = NEW.package_id AND organization_id = NEW.organization_id FOR UPDATE;
  IF NOT FOUND OR v_package.status <> 'active' THEN
    RAISE EXCEPTION 'Session package unavailable' USING ERRCODE = '23514';
  END IF;
  SELECT count(*) INTO v_used FROM public.appointments
   WHERE organization_id = NEW.organization_id AND package_id = NEW.package_id AND status <> 'cancelled' AND id <> NEW.id;
  IF v_package.already_used + v_used >= v_package.total_sessions THEN
    RAISE EXCEPTION 'Session package exhausted' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.enforce_session_package_balance() FROM PUBLIC;
CREATE TRIGGER enforce_session_package_balance BEFORE INSERT OR UPDATE OF package_id ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_session_package_balance();
