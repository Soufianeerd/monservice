'use client';

import { importClientsAction } from '@/app/actions/client.actions';
import ListImport, { type ListImportConfig } from '@/components/import/ListImport';
import { CLIENT_IMPORT_FIELDS, missingClientFields, readClients, type ClientImportInput } from '@/lib/clients/import';
import { parsePhone } from '@/lib/import/table';

const config: ListImportConfig<ClientImportInput> = {
  fields: CLIENT_IMPORT_FIELDS,
  missing: missingClientFields,
  read: (rows, mapping) => readClients(rows, mapping).map((row) => (row.ok ? { line: row.line, ok: true, value: row.client, notes: row.notes } : row)),
  send: importClientsAction,
  example: (key, raw) => (key === 'phone' ? parsePhone(raw) : raw),
  template: {
    fileName: 'modele-clients.csv',
    rows: [
      ['Société', 'Nom', 'Prénom', 'Téléphone', 'E-mail', 'Adresse', 'Code postal', 'Ville', 'Notes'],
      ['Exemple SARL', 'Durand', 'Claire', '03 00 00 00 00', 'contact@exemple.fr', '1 rue de l’Exemple', '57000', 'Metz', ''],
      ['', 'Petit', 'Paul', '06 00 00 00 00', '', '2 rue de l’Exemple', '54000', 'Nancy', 'Portail bleu'],
    ],
  },
  listHref: '/clients',
  text: {
    testId: 'client-import', list: 'Clients', title: 'Importer vos clients', one: 'client', many: 'clients',
    addedOne: 'client ajouté', addedMany: 'clients ajoutés', view: 'Voir vos clients',
    headers: 'Société, Nom, Téléphone', needed: 'une colonne Société ou Nom suffit',
    rerun: 'les clients déjà ajoutés ne seront pas créés deux fois',
  },
};

/** Reprise d'une liste de clients : univers général et BTP. */
export default function ClientImport() {
  return <ListImport config={config} />;
}
