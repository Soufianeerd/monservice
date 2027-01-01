import type { ParamedicalProfessionPack } from './types';

export const SOPHROLOGIST_PACK: ParamedicalProfessionPack = {
  profession: 'sophrologist',
  label: 'Sophrologue',
  clinicalHeaderTitle: 'Suivi des séances de sophrologie',
  terminology: {
    customerSingular: 'Client',
    customerPlural: 'Clients',
    appointmentSingular: 'Séance',
    appointmentPlural: 'Séances',
    serviceSingular: 'Séance de sophrologie',
    servicePlural: 'Séances de sophrologie',
    assessmentLabel: 'Premier entretien',
    followUpLabel: 'Séance',
    clinicalRecordHeading: 'Suivi des séances et des objectifs',
  },
  appointmentTypePresets: [
    { id: 'sophrologist.first', name: 'Premier entretien', description: 'Objectif, attentes et découverte de la pratique.', durationMinutes: 75, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
    { id: 'sophrologist.session', name: 'Séance individuelle', description: 'Séance de sophrologie en individuel.', durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
    { id: 'sophrologist.group', name: 'Séance en groupe', description: 'Séance collective.', durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, slotStepMinutes: 15 },
  ],
  formTemplatePresets: [
    {
      id: 'sophrologist.intake_form',
      name: 'Premier entretien',
      kind: 'assessment',
      description: 'Objectif et attentes du client.',
      schema: {
        fields: [
          { id: 'objectif', label: 'Objectif de l’accompagnement', type: 'textarea', required: true, placeholder: 'Préparer un examen, mieux dormir, gérer le stress...' },
          { id: 'contexte', label: 'Contexte', type: 'textarea', required: false, placeholder: 'Ce que le client souhaite partager...' },
          { id: 'precautions', label: 'Précautions signalées', type: 'textarea', required: false, placeholder: 'Points signalés par le client (la sophrologie ne remplace pas un avis médical)...' },
        ],
      },
    },
    {
      id: 'sophrologist.session_form',
      name: 'Séance',
      kind: 'follow_up',
      description: 'Exercices et retour du client.',
      schema: {
        fields: [
          { id: 'exercices', label: 'Exercices proposés', type: 'textarea', required: true, placeholder: 'Respiration, relaxation dynamique, visualisation...' },
          { id: 'entrainement', label: 'À pratiquer d’ici la prochaine séance', type: 'textarea', required: false, placeholder: 'Exercices, fréquence...' },
          { id: 'ressenti', label: 'Ressenti du client (1-5)', type: 'scale', min: 1, max: 5, step: 1, required: false },
        ],
      },
    },
  ],
  measurementPresets: [
    { code: 'serenity_scale', label: 'Sérénité ressentie (0-10)', valueType: 'numeric', unit: null, description: 'Niveau de sérénité déclaré par le client, de 0 à 10.' },
  ],
};
