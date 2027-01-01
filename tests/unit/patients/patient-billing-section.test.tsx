// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock('@/app/actions/patient-portal.actions', () => ({
  grantPatientPortalAccessAction: vi.fn(), revokePatientPortalAccessAction: vi.fn(), assignQuestionnaireToPatientAction: vi.fn(),
  listPatientPortalAccessAction: reads, listPatientQuestionnairesAction: reads,
}));
vi.mock('@/app/actions/patient-billing.actions', () => ({ createPatientInvoiceAction: vi.fn(), listPatientInvoicesAction: reads }));
vi.mock('@/app/actions/clinical-record.actions', () => ({ listClinicalFormTemplatesAction: reads }));
vi.mock('@/hooks/useCareVocabulary', () => ({ useCareVocabulary: () => (text: string) => text }));
vi.mock('@/components/layout/ClientAccessContext', () => ({ useClientAccess: () => false }));

import PatientPortalAndBillingSection from '@/components/patients/PatientPortalAndBillingSection';

beforeEach(() => reads.mockClear());
const detail = { patient: { id: 'pat-1', email: null }, representatives: [] } as never;
const invoice = (number: string) => ({ id: number, invoiceNumber: number, status: 'paid', totalTTC: 90, issueDate: '2027-01-01', dueDate: '2027-01-01', lines: [] });
const related = (...numbers: string[]) => ({ accesses: [], questionnaires: [], templates: [], invoices: numbers.map(invoice) }) as never;

it('n’occupe pas la file des actions à l’ouverture de la fiche, et affiche les factures reçues', () => {
  render(<PatientPortalAndBillingSection patientDetail={detail} related={related('FAC-1')} />);
  expect(reads).not.toHaveBeenCalled();
  expect(screen.getByText(/FAC-1/)).toBeTruthy();
});

it('affiche la facture d’un forfait dès que la page est actualisée', () => {
  const view = render(<PatientPortalAndBillingSection patientDetail={detail} related={related('FAC-1')} />);
  view.rerender(<PatientPortalAndBillingSection patientDetail={detail} related={related('FAC-2', 'FAC-1')} />);
  expect(screen.getByText(/FAC-2/)).toBeTruthy();
});
