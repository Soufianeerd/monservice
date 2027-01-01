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
import { withReadScope } from '@/lib/db/read-scope';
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

  // Identité et praticien d'abord, hors du lot de lecture (voir read-scope.ts).
  // Réservé au praticien actif (secrétariat : ni dossier, ni factures de soins).
  const clinical = await requireClinicalPractitionerContext().catch((error: unknown) => {
    if (isAppError(error)) return null;
    throw error;
  });
  // Espace patient fermé en V1 : ses données ne sont pas chargées.
  const portal = clinical && isClientAccessEnabled() ? clinical : null;

  // Une seule transaction pour toute la fiche : lues une par une, ces données
  // retardaient de plusieurs secondes l'affichage d'un forfait enregistré.
  const [detail, allRepresentatives, packages, invoices, accesses, questionnaires, templates] = await withReadScope(() => Promise.all([
    patientRegistryService.getPatientDetail(organization.id, patientId),
    patientRegistryService.listRepresentatives(organization.id),
    listPatientPackages(organization.id, patientId),
    clinical ? patientBillingService.listPatientInvoices(organization.id, patientId) : [],
    portal ? patientPortalService.listPortalAccessesForPatient(organization.id, patientId) : [],
    portal ? patientPortalService.listQuestionnairesForPractitioner(organization.id, portal.practitionerId, patientId) : [],
    portal ? clinicalRecordService.listFormTemplates(organization.id, portal.practitionerId) : [],
  ]));
  if (!detail) {
    notFound();
  }
  const related = { invoices, accesses, questionnaires, templates };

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
