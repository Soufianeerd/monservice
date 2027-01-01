import { redirect } from 'next/navigation';
import ClientImport from '@/components/crm/ClientImport';
import { requireProfessional } from '@/lib/auth/session';
import { getOrganizationForRequest } from '@/lib/services/organization-request';
import { resolveWorkspace } from '@/lib/workspaces';

export default async function ClientImportPage() {
  const context = await requireProfessional();
  const organization = context.organizationId ? await getOrganizationForRequest(context.organizationId) : null;
  // Santé et bien-être : la liste se reprend dans le registre, avec date de naissance.
  if (organization && resolveWorkspace({ sector: organization.sector, profession: organization.profession, country: organization.country }).type === 'paramedical') redirect('/patients/import');
  return <ClientImport />;
}
