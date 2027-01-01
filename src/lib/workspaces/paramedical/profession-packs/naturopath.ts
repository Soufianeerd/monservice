import type { ParamedicalProfessionPack } from './types';

export const NATUROPATH_PACK: ParamedicalProfessionPack = {
  profession: 'naturopath',
  label: 'Naturopathe',
  clinicalHeaderTitle: 'Suivi d’accompagnement',
  terminology: {
    customerSingular: 'Client',
    customerPlural: 'Clients',
    appointmentSingular: 'Séance',
    appointmentPlural: 'Séances',
    serviceSingular: 'Consultation de naturopathie',
    servicePlural: 'Consultations de naturopathie',
    assessmentLabel: 'Premier entretien',
    followUpLabel: 'Séance',
    clinicalRecordHeading: 'Suivi des habitudes de vie',
  },
  appointmentTypePresets: [
    { id: 'naturopath.first', name: 'Premier entretien', description: 'Habitudes de vie, attentes et objectifs.', durationMinutes: 90, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
    { id: 'naturopath.follow_up', name: 'Consultation de suivi', description: 'Point sur les conseils donnés et ajustements.', durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
  ],
  formTemplatePresets: [
    {
      id: 'naturopath.intake_form',
      name: 'Premier entretien',
      kind: 'assessment',
      description: 'Attentes et habitudes de vie déclarées par le client.',
      schema: {
        fields: [
          { id: 'attentes', label: 'Attentes du client', type: 'textarea', required: true, placeholder: 'Énergie, sommeil, alimentation, gestion du stress...' },
          { id: 'habitudes', label: 'Habitudes de vie', type: 'textarea', required: false, placeholder: 'Alimentation, activité, sommeil, rythme...' },
          { id: 'precautions', label: 'Précautions signalées', type: 'textarea', required: false, placeholder: 'Points signalés par le client (la naturopathie ne remplace pas un avis médical)...' },
        ],
      },
    },
    {
      id: 'naturopath.session_form',
      name: 'Séance',
      kind: 'follow_up',
      description: 'Échanges et conseils de la séance.',
      schema: {
        fields: [
          { id: 'echanges', label: 'Échanges de la séance', type: 'textarea', required: true, placeholder: 'Évolution, difficultés, questions...' },
          { id: 'conseils', label: 'Conseils donnés', type: 'textarea', required: false, placeholder: 'Alimentation, mouvement, respiration...' },
          { id: 'ressenti', label: 'Ressenti du client (1-5)', type: 'scale', min: 1, max: 5, step: 1, required: false },
        ],
      },
    },
  ],
  measurementPresets: [
    { code: 'vitality_scale', label: 'Vitalité ressentie (0-10)', valueType: 'numeric', unit: null, description: 'Niveau d’énergie déclaré par le client, de 0 à 10.' },
  ],
};
