import { notFound } from 'next/navigation';
import { requireProfessional } from '@/lib/auth/session';
import { getOrganizationForRequest } from '@/lib/services/organization-request';
import { resolveWorkspace } from '@/lib/workspaces';
import PatientImport from '@/components/patients/PatientImport';

export default async function PatientImportPage() {
  const context = await requireProfessional();
  const organization = context.organizationId ? await getOrganizationForRequest(context.organizationId) : null;
  if (!organization) notFound();
  const workspace = resolveWorkspace({ sector: organization.sector, profession: organization.profession, country: organization.country });
  if (workspace.type !== 'paramedical') notFound();
  return <PatientImport />;
}
