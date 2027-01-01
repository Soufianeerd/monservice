import type { ParamedicalProfessionPack } from './types';

export const REFLEXOLOGIST_PACK: ParamedicalProfessionPack = {
  profession: 'reflexologist',
  label: 'Réflexologue',
  clinicalHeaderTitle: 'Fiche de suivi bien-être',
  terminology: {
    customerSingular: 'Client',
    customerPlural: 'Clients',
    appointmentSingular: 'Séance',
    appointmentPlural: 'Séances',
    serviceSingular: 'Séance de réflexologie',
    servicePlural: 'Séances de réflexologie',
    assessmentLabel: 'Entretien préalable',
    followUpLabel: 'Séance',
    clinicalRecordHeading: 'Préférences et historique des séances',
  },
  appointmentTypePresets: [
    { id: 'reflexologist.feet', name: 'Réflexologie plantaire', description: 'Séance de réflexologie des pieds.', durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
    { id: 'reflexologist.hands', name: 'Réflexologie palmaire', description: 'Séance de réflexologie des mains.', durationMinutes: 45, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
  ],
  formTemplatePresets: [
    {
      id: 'reflexologist.intake_form',
      name: 'Entretien préalable',
      kind: 'assessment',
      description: 'Attentes, préférences et précautions signalées par le client.',
      schema: {
        fields: [
          { id: 'attentes', label: 'Attentes du client', type: 'textarea', required: true, placeholder: 'Détente, récupération, gestion du stress...' },
          { id: 'preferences', label: 'Préférences', type: 'textarea', required: false, placeholder: 'Pression, zones sensibles...' },
          { id: 'precautions', label: 'Précautions signalées', type: 'textarea', required: false, placeholder: 'Points signalés par le client (la réflexologie ne remplace pas un avis médical)...' },
        ],
      },
    },
    {
      id: 'reflexologist.session_form',
      name: 'Séance',
      kind: 'follow_up',
      description: 'Déroulé et ressenti de la séance.',
      schema: {
        fields: [
          { id: 'deroule', label: 'Déroulé de la séance', type: 'textarea', required: true, placeholder: 'Zones travaillées, durée...' },
          { id: 'ressenti', label: 'Ressenti du client (1-5)', type: 'scale', min: 1, max: 5, step: 1, required: false },
        ],
      },
    },
  ],
  measurementPresets: [
    { code: 'reflexology_relaxation_scale', label: 'Détente ressentie (0-10)', valueType: 'numeric', unit: null, description: 'Niveau de détente déclaré par le client après la séance, de 0 à 10.' },
  ],
};
