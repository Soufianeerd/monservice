import { getOrganizationForRequest } from '@/lib/services/organization-request';
import { requireProfessional } from '@/lib/auth/session';
import { resolveWorkspace } from '@/lib/workspaces';
import { patientRegistryService } from '@/lib/services/patient-registry.service';
import { requireClinicalPractitionerContext } from '@/lib/clinical/auth';
import { isAppError } from '@/lib/errors';
import { isClientAccessEnabled } from '@/lib/launch/client-access';
import { clinicalRecordService } from '@/lib/services/clinical-record.service';
import { patientBillingService } from '@/lib/services/patient-billing.service';
import { patientPortalService } from '@/lib/services/patient-portal.service';
import { listPatientPackages } from '@/lib/services/session-package.service';
import { notFound } from 'next/navigation';
import PatientDetailManager from '@/components/patients/PatientDetailManager';

interface PatientDetailPageProps {
  params: Promise<{ id: string }> | { id: string };
}

export default async function PatientDetailPage(props: PatientDetailPageProps) {
  const resolvedParams = await props.params;
  const patientId = resolvedParams.id;

  const context = await requireProfessional();
  if (!context.organizationId) {
    notFound();
  }

  const organization = await getOrganizationForRequest(context.organizationId);
  if (!organization) {
    notFound();
  }

  const workspace = resolveWorkspace({
    sector: organization.sector,
    profession: organization.profession,
    country: organization.country,
  });

  if (workspace.type !== 'paramedical') {
    notFound();
  }

  const detail = await patientRegistryService.getPatientDetail(organization.id, patientId);
  if (!detail) {
    notFound();
  }

  const allRepresentatives = await patientRegistryService.listRepresentatives(organization.id);

  const packages = await listPatientPackages(organization.id, patientId);

  // Réservé au praticien actif (secrétariat : ni dossier, ni factures de soins).
  const clinical = await requireClinicalPractitionerContext().catch((error: unknown) => {
    if (isAppError(error)) return null;
    throw error;
  });
  // Espace patient fermé en V1 : ses données ne sont pas chargées.
  const portal = clinical && isClientAccessEnabled() ? clinical : null;
  const related = {
    invoices: clinical ? await patientBillingService.listPatientInvoices(organization.id, patientId) : [],
    accesses: portal ? await patientPortalService.listPortalAccessesForPatient(organization.id, patientId) : [],
    questionnaires: portal ? await patientPortalService.listQuestionnairesForPractitioner(organization.id, portal.practitionerId, patientId) : [],
    templates: portal ? await clinicalRecordService.listFormTemplates(organization.id, portal.practitionerId) : [],
  };

  return (
    <PatientDetailManager
      initialDetail={detail}
      allRepresentatives={allRepresentatives}
      canAccessClinical={Boolean(clinical)}
      packages={packages}
      related={related}
    />
  );
}
