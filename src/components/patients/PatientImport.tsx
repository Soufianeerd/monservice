'use client';

import { useMemo } from 'react';
import { importPatientsAction } from '@/app/actions/patient-registry.actions';
import ListImport, { type ListImportConfig } from '@/components/import/ListImport';
import { useCareVocabulary } from '@/hooks/useCareVocabulary';
import { IMPORT_FIELDS, missingFields, parseBirthDate, parsePhone, readPatients } from '@/lib/patients/import';
import type { PatientCreateInput } from '@/lib/patients/validation';

const TEMPLATE = [['Nom', 'Prénom', 'Date de naissance', 'Sexe', 'Téléphone', 'E-mail', 'Adresse', 'Code postal', 'Ville'], ['Durand', 'Claire', '14/02/1985', 'F', '06 00 00 00 00', 'claire@exemple.fr', '1 rue de l’Exemple', '57000', 'Metz']];

/** Reprise d'une liste de patients (ou de clients, pour le bien-être). */
export default function PatientImport() {
  const t = useCareVocabulary();
  const config = useMemo<ListImportConfig<PatientCreateInput>>(() => ({
    fields: IMPORT_FIELDS,
    missing: missingFields,
    read: (rows, mapping) => readPatients(rows, mapping).map((row) => (row.ok ? { line: row.line, ok: true, value: row.patient, notes: row.notes } : row)),
    send: importPatientsAction,
    example: (key, raw) => {
      if (key === 'phone') return parsePhone(raw);
      return key === 'birthDate' ? parseBirthDate(raw)?.split('-').reverse().join('/') ?? raw : raw;
    },
    template: { fileName: 'modele-patients.csv', rows: TEMPLATE },
    listHref: '/patients',
    text: {
      testId: 'patient-import', list: t('Patients'), title: t('Importer vos patients'), one: t('patient'), many: t('patients'),
      addedOne: t('patient ajouté'), addedMany: t('patients ajoutés'), view: t('Voir vos patients'),
      headers: 'Nom, Prénom, Date de naissance', needed: 'nom, prénom et date de naissance sont nécessaires',
      rerun: 'les personnes déjà ajoutées ne seront pas créées deux fois',
    },
  }), [t]);
  return <ListImport config={config} />;
}
