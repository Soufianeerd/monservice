-- 0028 — Une séance, une facture.
--
-- La clôture d'une séance peut émettre sa facture. Le lien permet d'afficher
-- ce qui reste à facturer et empêche, dans la base, de facturer deux fois la
-- même séance (une facture annulée libère la séance). Colonne facultative :
-- aucune facture existante n'est modifiée. Migration additive ; le script
-- l'exécute dans une seule transaction.

ALTER TABLE public.invoices ADD COLUMN appointment_id text;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_appointment_fk
  FOREIGN KEY (appointment_id, organization_id) REFERENCES public.appointments (id, organization_id)
  ON DELETE SET NULL (appointment_id);
CREATE UNIQUE INDEX invoices_appointment_unique ON public.invoices (organization_id, appointment_id)
  WHERE appointment_id IS NOT NULL AND status <> 'cancelled';
