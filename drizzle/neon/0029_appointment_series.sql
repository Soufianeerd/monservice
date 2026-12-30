-- 0029 — Rendez-vous qui se répètent.
--
-- Les séances d'une même série partagent un identifiant : il permet
-- d'annuler d'un geste toutes celles qui restent. Chaque séance demeure un
-- rendez-vous ordinaire (mêmes contrôles de chevauchement et d'isolation).
-- Colonne facultative, aucun rendez-vous existant n'est modifié. Migration
-- additive ; le script l'exécute dans une seule transaction.

ALTER TABLE public.appointments ADD COLUMN series_id text;
CREATE INDEX appointments_series_idx ON public.appointments (organization_id, series_id, starts_at)
  WHERE series_id IS NOT NULL;
