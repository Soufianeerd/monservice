-- 0031 — Rendez-vous et interventions qui se répètent, nouveaux métiers du bien-être.
--
-- 1. Comme pour les séances (0029), les rendez-vous de l'univers général (tâches
--    datées) et les interventions d'une même série partagent un identifiant :
--    il permet d'annuler d'un geste celles qui restent.
-- 2. Naturopathe, sophrologue, réflexologue et esthéticienne rejoignent
--    l'univers santé et bien-être.
--
-- Migration additive : deux colonnes facultatives, et deux contraintes élargies
-- (les listes précédentes sont reprises à l'identique, aucune ligne existante ne
-- peut les violer). Le script l'exécute dans une seule transaction.

ALTER TABLE public.tasks ADD COLUMN series_id text;
CREATE INDEX tasks_series_idx ON public.tasks (organization_id, series_id)
  WHERE series_id IS NOT NULL;

ALTER TABLE public.field_service_work_orders ADD COLUMN series_id text;
CREATE INDEX field_service_work_orders_series_idx ON public.field_service_work_orders (organization_id, series_id, scheduled_start)
  WHERE series_id IS NOT NULL;

ALTER TABLE public.organizations DROP CONSTRAINT organizations_sector_profession_check;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_sector_profession_check CHECK (((((sector = 'health'::text) AND (profession = ANY (ARRAY['physiotherapist'::text, 'osteopath'::text, 'speech_therapist'::text, 'podiatrist'::text, 'occupational_therapist'::text, 'psychomotor_therapist'::text, 'dietitian'::text, 'psychologist'::text, 'sport_coach'::text, 'nutritionist'::text, 'wellness_massage'::text, 'naturopath'::text, 'sophrologist'::text, 'reflexologist'::text, 'beautician'::text]))) OR ((sector = ANY (ARRAY['field_services'::text, 'artisan'::text])) AND (profession = ANY (ARRAY['mason'::text, 'plumber'::text, 'electrician'::text, 'heating_technician'::text, 'hvac_technician'::text, 'roofer'::text, 'carpenter'::text, 'joiner'::text, 'painter'::text, 'plasterer'::text, 'insulation_specialist'::text, 'tiler'::text, 'earthworks_contractor'::text, 'facade_specialist'::text, 'locksmith'::text, 'glazier'::text, 'sanitation_specialist'::text, 'renovation_contractor'::text, 'pool_specialist'::text, 'architect'::text, 'construction_project_manager'::text, 'engineering_office'::text, 'quantity_surveyor'::text, 'maintenance_technician'::text, 'technical_installer'::text, 'auto_mechanic'::text, 'auto_body_repairer'::text, 'auto_service_center'::text, 'phone_repairer'::text, 'computer_repairer'::text, 'appliance_repairer'::text, 'electronics_repairer'::text, 'landscaper'::text, 'custom_manufacturer'::text, 'artisan_retailer'::text, 'technical_service_provider'::text]))) OR ((sector = 'freelance'::text) AND (profession = ANY (ARRAY['lawyer'::text, 'legal_advisor'::text, 'notary'::text, 'bailiff'::text, 'accountant'::text, 'wealth_advisor'::text, 'insurance_broker'::text, 'real_estate_agent'::text, 'business_consultant'::text, 'it_consultant'::text, 'hr_consultant'::text, 'virtual_assistant'::text, 'web_developer'::text, 'graphic_designer'::text, 'photographer'::text, 'videographer'::text, 'community_manager'::text, 'copywriter'::text, 'translator'::text, 'architect_interior'::text, 'musician'::text, 'dj'::text, 'event_planner'::text, 'entertainer'::text, 'artist'::text, 'trainer'::text, 'private_tutor'::text, 'business_coach'::text, 'music_teacher'::text, 'home_cleaning'::text, 'home_help'::text, 'childcare'::text, 'pet_care'::text, 'concierge'::text]))) OR (profession IS NULL)) AND (NOT ((sector IS NULL) AND (profession IS NOT NULL)))));

ALTER TABLE public.practice_practitioners DROP CONSTRAINT practice_practitioners_profession_check;
ALTER TABLE public.practice_practitioners ADD CONSTRAINT practice_practitioners_profession_check CHECK ((profession = ANY (ARRAY['physiotherapist'::text, 'osteopath'::text, 'speech_therapist'::text, 'podiatrist'::text, 'occupational_therapist'::text, 'psychomotor_therapist'::text, 'dietitian'::text, 'psychologist'::text, 'sport_coach'::text, 'nutritionist'::text, 'wellness_massage'::text, 'naturopath'::text, 'sophrologist'::text, 'reflexologist'::text, 'beautician'::text])));
