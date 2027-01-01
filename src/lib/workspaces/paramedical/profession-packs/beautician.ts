import type { ParamedicalProfessionPack } from './types';

export const BEAUTICIAN_PACK: ParamedicalProfessionPack = {
  profession: 'beautician',
  label: 'Esthéticienne / Esthéticien',
  shortLabel: 'Esthéticienne',
  clinicalHeaderTitle: 'Fiche beauté',
  terminology: {
    customerSingular: 'Client',
    customerPlural: 'Clients',
    appointmentSingular: 'Séance',
    appointmentPlural: 'Séances',
    serviceSingular: 'Prestation esthétique',
    servicePlural: 'Prestations esthétiques',
    assessmentLabel: 'Premier rendez-vous',
    followUpLabel: 'Séance',
    clinicalRecordHeading: 'Préférences et historique des prestations',
  },
  appointmentTypePresets: [
    { id: 'beautician.facial', name: 'Soin du visage', description: 'Nettoyage, gommage et masque.', durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
    { id: 'beautician.waxing', name: 'Épilation', description: 'Épilation à la cire, une zone ou plusieurs.', durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 10, slotStepMinutes: 15 },
    { id: 'beautician.nails', name: 'Beauté des mains ou des pieds', description: 'Manucure ou beauté des pieds.', durationMinutes: 45, bufferBeforeMinutes: 0, bufferAfterMinutes: 10, slotStepMinutes: 15 },
    { id: 'beautician.makeup', name: 'Maquillage', description: 'Mise en beauté pour une occasion.', durationMinutes: 45, bufferBeforeMinutes: 0, bufferAfterMinutes: 10, slotStepMinutes: 15 },
  ],
  formTemplatePresets: [
    {
      id: 'beautician.intake_form',
      name: 'Premier rendez-vous',
      kind: 'assessment',
      description: 'Attentes, préférences et sensibilités signalées par le client.',
      schema: {
        fields: [
          { id: 'attentes', label: 'Attentes du client', type: 'textarea', required: true, placeholder: 'Prestation souhaitée, occasion, fréquence...' },
          { id: 'preferences', label: 'Préférences', type: 'textarea', required: false, placeholder: 'Produits, parfums, couleurs...' },
          { id: 'precautions', label: 'Sensibilités signalées', type: 'textarea', required: false, placeholder: 'Produits à éviter, peau réactive...' },
        ],
      },
    },
    {
      id: 'beautician.session_form',
      name: 'Séance',
      kind: 'follow_up',
      description: 'Prestation réalisée et produits utilisés.',
      schema: {
        fields: [
          { id: 'prestation', label: 'Prestation réalisée', type: 'textarea', required: true, placeholder: 'Type de prestation, zones, durée...' },
          { id: 'produits', label: 'Produits utilisés ou conseillés', type: 'textarea', required: false, placeholder: 'Marque, référence, couleur...' },
          { id: 'ressenti', label: 'Ressenti du client (1-5)', type: 'scale', min: 1, max: 5, step: 1, required: false },
        ],
      },
    },
  ],
  measurementPresets: [
    { code: 'satisfaction_scale', label: 'Satisfaction (0-10)', valueType: 'numeric', unit: null, description: 'Satisfaction déclarée par le client après la prestation, de 0 à 10.' },
  ],
};
