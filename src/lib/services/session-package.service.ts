import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { db } from '@/lib/db/server';
import { appointments, invoices, sessionPackages } from '@/lib/db/schema';
import { AppError } from '@/lib/errors';
import { createSessionPackageSchema, type CreateSessionPackageInput, type SessionPackageDTO } from '@/lib/packages/types';
import { invoiceService } from './invoice.service';
import { patientBillingService } from './patient-billing.service';

/**
 * Séances utilisées : celles d'avant MonService + les rendez-vous décomptés non
 * annulés. Noms de tables écrits en clair : Drizzle retire le préfixe des
 * colonnes dans une requête sans jointure, ce qui fausserait la sous-requête.
 */
export const usedSessions = sql<number>`(session_packages.already_used + (select count(*) from appointments counted where counted.package_id = session_packages.id and counted.organization_id = session_packages.organization_id and counted.status <> 'cancelled'))`.mapWith(Number);

export async function listPatientPackages(organizationId: string, patientId: string): Promise<SessionPackageDTO[]> {
  const rows = await db.select({
    id: sessionPackages.id, patientId: sessionPackages.patientId, label: sessionPackages.label, total: sessionPackages.totalSessions,
    status: sessionPackages.status, used: usedSessions, invoiceId: invoices.id, invoiceNumber: invoices.number, invoiceStatus: invoices.status,
  }).from(sessionPackages)
    .leftJoin(invoices, and(eq(invoices.id, sessionPackages.invoiceId), eq(invoices.organizationId, sessionPackages.organizationId)))
    .where(and(eq(sessionPackages.organizationId, organizationId), eq(sessionPackages.patientId, patientId)))
    .orderBy(sessionPackages.status, desc(sessionPackages.createdAt));
  return rows.map((row) => ({
    id: row.id, patientId: row.patientId, label: row.label, total: row.total, used: row.used, remaining: row.total - row.used,
    active: row.status === 'active',
    invoice: row.invoiceId && row.invoiceNumber ? { id: row.invoiceId, number: row.invoiceNumber, paid: row.invoiceStatus === 'paid' } : null,
  }));
}

/** Vend un forfait : le forfait, sa facture et son règlement sont créés ensemble. */
export async function createSessionPackage(
  context: { organizationId: string; practitionerId: string; userId: string },
  rawInput: CreateSessionPackageInput,
): Promise<string> {
  const input = createSessionPackageSchema.parse(rawInput);
  const { organizationId, practitionerId, userId } = context;
  return db.transaction(async (tx) => {
    let invoiceId: string | null = null;
    if (input.invoice) {
      const today = new Date().toISOString().slice(0, 10);
      const invoice = await patientBillingService.createPatientInvoice(organizationId, practitionerId, userId, {
        patientId: input.patientId, dueDate: today,
        lines: [{ description: `${input.label} (${input.total} séances)`, quantity: 1, unitPrice: input.invoice.amount, vatRate: input.invoice.vatRate }],
      });
      invoiceId = invoice.id;
      if (input.invoice.paidWith) await invoiceService.recordManualPayment(invoiceId, organizationId, userId, { paidOn: today, method: input.invoice.paidWith });
    }
    const id = randomUUID();
    await tx.insert(sessionPackages).values({
      id, organizationId, patientId: input.patientId, label: input.label, totalSessions: input.total, alreadyUsed: input.alreadyUsed, invoiceId,
    });
    return id;
  });
}

/** Un forfait clôturé ne peut plus être décompté ; son historique est conservé. */
export async function closeSessionPackage(organizationId: string, packageId: string): Promise<string> {
  const [closed] = await db.update(sessionPackages).set({ status: 'closed', updatedAt: sql`now()` })
    .where(and(eq(sessionPackages.id, packageId), eq(sessionPackages.organizationId, organizationId), ne(sessionPackages.status, 'closed')))
    .returning({ patientId: sessionPackages.patientId });
  if (!closed) throw new AppError('Forfait introuvable ou déjà clôturé.', 404, 'PACKAGE_NOT_FOUND');
  return closed.patientId;
}

/** Décompte une séance. La base refuse elle aussi tout dépassement. */
export async function consumeSessionPackage(organizationId: string, appointmentId: string, packageId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [appointment] = await tx.select({ patientId: appointments.patientId, packageId: appointments.packageId, status: appointments.status })
      .from(appointments).where(and(eq(appointments.id, appointmentId), eq(appointments.organizationId, organizationId))).limit(1).for('update');
    if (!appointment || appointment.status !== 'scheduled') throw new AppError('Cette séance ne peut pas être décomptée.', 409, 'APPOINTMENT_NOT_ELIGIBLE');
    if (appointment.packageId) throw new AppError('Cette séance est déjà décomptée d’un forfait.', 409, 'SESSION_ALREADY_COUNTED');
    const [billed] = await tx.select({ number: invoices.number }).from(invoices)
      .where(and(eq(invoices.organizationId, organizationId), eq(invoices.appointmentId, appointmentId), ne(invoices.status, 'cancelled'))).limit(1);
    if (billed) throw new AppError(`Cette séance est déjà facturée (${billed.number}).`, 409, 'SESSION_ALREADY_BILLED');
    // Verrou d'abord, comptage ensuite : le nombre lu est à jour.
    await tx.select({ id: sessionPackages.id }).from(sessionPackages)
      .where(and(eq(sessionPackages.id, packageId), eq(sessionPackages.organizationId, organizationId))).for('update');
    const [found] = await tx.select({ total: sessionPackages.totalSessions, status: sessionPackages.status, used: usedSessions }).from(sessionPackages)
      .where(and(eq(sessionPackages.id, packageId), eq(sessionPackages.organizationId, organizationId), eq(sessionPackages.patientId, appointment.patientId))).limit(1);
    if (!found || found.status !== 'active') throw new AppError('Ce forfait n’est plus disponible.', 409, 'PACKAGE_UNAVAILABLE');
    if (found.used >= found.total) throw new AppError('Ce forfait est terminé : il ne reste plus de séance.', 409, 'PACKAGE_EXHAUSTED');
    await tx.update(appointments).set({ packageId, updatedAt: sql`now()` })
      .where(and(eq(appointments.id, appointmentId), eq(appointments.organizationId, organizationId)));
  });
}
