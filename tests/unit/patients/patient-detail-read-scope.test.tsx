import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const h = vi.hoisted(() => ({
  inScope: false,
  reads: [] as string[],
  clinical: vi.fn(),
  detail: vi.fn(),
  manager: vi.fn(),
  portal: true,
}));
/** Chaque lecture note si elle part dans le lot commun. */
const read = (name: string, value: unknown) => async () => { h.reads.push(`${name}:${h.inScope}`); return value; };

vi.mock('@/lib/db/read-scope', () => ({
  withReadScope: async (fn: () => Promise<unknown>) => { h.inScope = true; const pending = fn(); h.inScope = false; return pending; },
}));
vi.mock('@/lib/auth/session', () => ({ requireProfessional: async () => ({ organizationId: 'org', userId: 'u' }) }));
vi.mock('@/lib/services/organization-request', () => ({ getOrganizationForRequest: async () => ({ id: 'org', sector: 'health', profession: 'physiotherapist', country: 'FR' }) }));
vi.mock('@/lib/clinical/auth', () => ({ requireClinicalPractitionerContext: () => h.clinical(h.inScope) }));
vi.mock('@/lib/launch/client-access', () => ({ isClientAccessEnabled: () => h.portal }));
vi.mock('@/lib/services/patient-registry.service', () => ({ patientRegistryService: {
  getPatientDetail: async () => { h.reads.push(`detail:${h.inScope}`); return h.detail(); },
  listRepresentatives: () => read('representatives', [])(),
} }));
vi.mock('@/lib/services/session-package.service', () => ({ listPatientPackages: () => read('packages', ['forfait'])() }));
vi.mock('@/lib/services/patient-billing.service', () => ({ patientBillingService: { listPatientInvoices: () => read('invoices', ['facture'])() } }));
vi.mock('@/lib/services/patient-portal.service', () => ({ patientPortalService: {
  listPortalAccessesForPatient: () => read('accesses', [])(),
  listQuestionnairesForPractitioner: () => read('questionnaires', [])(),
} }));
vi.mock('@/lib/services/clinical-record.service', () => ({ clinicalRecordService: { listFormTemplates: () => read('templates', [])() } }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); } }));
vi.mock('@/components/patients/PatientDetailManager', () => ({ default: (props: unknown) => { h.manager(props); return null; } }));

import PatientDetailPage from '@/app/(dashboard)/patients/[id]/page';
import { AppError } from '@/lib/errors';

const open = async () => render(await PatientDetailPage({ params: Promise.resolve({ id: 'p' }) }));

describe('fiche patient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.reads = [];
    h.portal = true;
    h.clinical.mockResolvedValue({ practitionerId: 'pr' });
    h.detail.mockReturnValue({ patient: {} });
  });

  it('lit toutes les données ensemble, le praticien étant identifié avant', async () => {
    await open();
    expect(h.clinical).toHaveBeenCalledWith(false);
    expect(h.reads).toEqual(['detail', 'representatives', 'packages', 'invoices', 'accesses', 'questionnaires', 'templates'].map((name) => `${name}:true`));
    expect(h.manager).toHaveBeenCalledWith(expect.objectContaining({ packages: ['forfait'], canAccessClinical: true, related: expect.objectContaining({ invoices: ['facture'] }) }));
  });

  it('ne lit aucune facture de soins sans praticien actif', async () => {
    h.clinical.mockRejectedValue(new AppError('refus', 403, 'CLINICAL_ACCESS_FORBIDDEN'));
    await open();
    expect(h.reads).toEqual(['detail:true', 'representatives:true', 'packages:true']);
    expect(h.manager).toHaveBeenCalledWith(expect.objectContaining({ canAccessClinical: false, related: expect.objectContaining({ invoices: [] }) }));
  });

  it('ne lit pas l’espace patient quand il est fermé', async () => {
    h.portal = false;
    await open();
    expect(h.reads).toEqual(['detail:true', 'representatives:true', 'packages:true', 'invoices:true']);
  });

  it('répond « introuvable » pour un patient inconnu', async () => {
    h.detail.mockReturnValue(null);
    await expect(open()).rejects.toThrow('NOT_FOUND');
  });
});
