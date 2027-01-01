import 'server-only';
import { and, asc, desc, eq, exists, gte, inArray, lt, ne, notExists, sql } from 'drizzle-orm';
import { db } from '@/lib/db/server';
import { withReadScope } from '@/lib/db/read-scope';
import {
  appointments, appointmentTypes, careEpisodes, clients, clinicalEncounters, clinicalNotes,
  invoiceLines, invoices, patientBillingLinks, patientProfiles, practiceLocations, practicePractitioners, practiceRooms, sessionPackages,
} from '@/lib/db/schema';
import { AppError } from '@/lib/errors';
import { OPEN_INVOICE_STATUSES } from '@/lib/growth/payment';
import { closeSessionSchema, sessionState, type CloseSessionInput, type PracticeDay, type PracticeDaySession } from '@/lib/practice-day/types';
import { formatUtcToLocal } from '@/lib/scheduling/availability';
import type { SkippedSession } from '@/lib/scheduling/series';
import { clinicalRecordService } from './clinical-record.service';
import { invoiceService } from './invoice.service';
import { patientBillingService } from './patient-billing.service';
import { schedulingService } from './scheduling.service';
import { consumeSessionPackage, usedSessions } from './session-package.service';

const DAY = 24 * 60 * 60 * 1000;
const LOOKBACK_CLOSE_DAYS = 7;
const LOOKBACK_NOTE_DAYS = 30;
const LOOKBACK_ABSENCE_DAYS = 14;

const patientName = sql<string>`upper(coalesce(${patientProfiles.usedName}, ${patientProfiles.birthName})) || ' ' || coalesce(${patientProfiles.usedFirstName}, ${patientProfiles.firstBirthName})`;
const localDay = (column: typeof appointments.startsAt) => sql<string>`to_char(${column} AT TIME ZONE ${appointments.timezone}, 'YYYY-MM-DD')`;
const joinPatient = and(eq(patientProfiles.id, appointments.patientId), eq(patientProfiles.organizationId, appointments.organizationId));

/**
 * « Aujourd'hui » : tout ce que le praticien a à faire, en une lecture.
 * `practitionerId` nul = secrétariat : séances de tout le cabinet, sans aucun
 * élément du dossier (la RLS l'interdit aussi).
 */
export async function getPracticeDay(organizationId: string, practitionerId: string | null, now: Date = new Date()): Promise<PracticeDay> {
  if (!organizationId) throw new AppError('Organisation requise', 400, 'BAD_REQUEST');
  const inOrg = eq(appointments.organizationId, organizationId);
  const own = practitionerId ? eq(appointments.practitionerId, practitionerId) : undefined;
  const isToday = sql`(${appointments.startsAt} AT TIME ZONE ${appointments.timezone})::date = (${now.toISOString()}::timestamptz AT TIME ZONE ${appointments.timezone})::date`;

  // Lectures seules, dans une transaction : elles partent en pipeline.
  const [sessionRows, noteRows, unpaidRows, unpaidTotal, absenceRows, priceRows, packageRows] = await withReadScope(() => Promise.all([
    db.select({
      id: appointments.id, status: appointments.status, startsAt: appointments.startsAt, endsAt: appointments.endsAt, timezone: appointments.timezone,
      patientId: appointments.patientId, patientName, practitionerId: appointments.practitionerId, practitionerName: practicePractitioners.displayName,
      typeId: appointments.appointmentTypeId, typeName: appointmentTypes.name, locationName: practiceLocations.name, roomName: practiceRooms.name,
      packageId: appointments.packageId, isToday: sql<boolean>`${isToday}`, encounterId: clinicalEncounters.id,
      note: sql<'draft' | 'final' | null>`(select case when bool_or(${clinicalNotes.status} = 'finalized') then 'final' when count(*) > 0 then 'draft' end from ${clinicalNotes} where ${clinicalNotes.encounterId} = ${clinicalEncounters.id} and ${clinicalNotes.organizationId} = ${appointments.organizationId})`,
      invoiceId: invoices.id, invoiceNumber: invoices.number, invoiceStatus: invoices.status,
    }).from(appointments)
      .innerJoin(patientProfiles, joinPatient)
      .innerJoin(practicePractitioners, and(eq(practicePractitioners.id, appointments.practitionerId), eq(practicePractitioners.organizationId, appointments.organizationId)))
      .innerJoin(appointmentTypes, and(eq(appointmentTypes.id, appointments.appointmentTypeId), eq(appointmentTypes.organizationId, appointments.organizationId)))
      .innerJoin(practiceLocations, and(eq(practiceLocations.id, appointments.locationId), eq(practiceLocations.organizationId, appointments.organizationId)))
      .leftJoin(practiceRooms, and(eq(practiceRooms.id, appointments.roomId), eq(practiceRooms.organizationId, appointments.organizationId)))
      .leftJoin(clinicalEncounters, and(eq(clinicalEncounters.appointmentId, appointments.id), eq(clinicalEncounters.organizationId, appointments.organizationId)))
      .leftJoin(invoices, and(eq(invoices.appointmentId, appointments.id), eq(invoices.organizationId, appointments.organizationId), ne(invoices.status, 'cancelled')))
      .where(and(inOrg, own, ne(appointments.status, 'cancelled'),
        gte(appointments.startsAt, new Date(now.getTime() - (LOOKBACK_CLOSE_DAYS + 1) * DAY)), lt(appointments.startsAt, new Date(now.getTime() + 2 * DAY)),
        sql`(${isToday} OR (${appointments.startsAt} < ${now.toISOString()}::timestamptz AND ${appointments.status} = 'scheduled' AND ${clinicalEncounters.id} IS NULL))`))
      .orderBy(asc(appointments.startsAt), asc(appointments.id)),
    practitionerId ? db.select({
      patientId: clinicalEncounters.patientId, patientName, occurredAt: clinicalEncounters.occurredAt,
      draft: sql<boolean>`${exists(db.select({ id: clinicalNotes.id }).from(clinicalNotes).where(and(eq(clinicalNotes.encounterId, clinicalEncounters.id), eq(clinicalNotes.organizationId, organizationId))))}`,
    }).from(clinicalEncounters)
      .innerJoin(patientProfiles, and(eq(patientProfiles.id, clinicalEncounters.patientId), eq(patientProfiles.organizationId, clinicalEncounters.organizationId)))
      .innerJoin(careEpisodes, and(eq(careEpisodes.id, clinicalEncounters.careEpisodeId), eq(careEpisodes.organizationId, clinicalEncounters.organizationId), eq(careEpisodes.status, 'active')))
      .where(and(eq(clinicalEncounters.organizationId, organizationId), eq(clinicalEncounters.practitionerId, practitionerId),
        gte(clinicalEncounters.occurredAt, new Date(now.getTime() - LOOKBACK_NOTE_DAYS * DAY)),
        notExists(db.select({ id: clinicalNotes.id }).from(clinicalNotes).where(and(eq(clinicalNotes.encounterId, clinicalEncounters.id), eq(clinicalNotes.organizationId, organizationId), eq(clinicalNotes.status, 'finalized'))))))
      .orderBy(desc(clinicalEncounters.occurredAt)).limit(5) : Promise.resolve([]),
    db.select({ id: invoices.id, number: invoices.number, name: clients.name, dueDate: invoices.dueDate, date: invoices.date, amount: invoices.totalTTC })
      .from(invoices).innerJoin(clients, and(eq(clients.id, invoices.clientId), eq(clients.organizationId, invoices.organizationId)))
      .where(and(eq(invoices.organizationId, organizationId), eq(invoices.type, 'invoice'), inArray(invoices.status, [...OPEN_INVOICE_STATUSES])))
      .orderBy(sql`coalesce(${invoices.dueDate}, ${invoices.date}) asc`, asc(invoices.id)).limit(4),
    db.select({ count: sql<number>`count(*)`.mapWith(Number), total: sql<number>`coalesce(sum(${invoices.totalTTC}), 0)`.mapWith(Number) })
      .from(invoices).where(and(eq(invoices.organizationId, organizationId), eq(invoices.type, 'invoice'), inArray(invoices.status, [...OPEN_INVOICE_STATUSES]))),
    db.select({ patientId: appointments.patientId, patientName, phone: patientProfiles.phone, date: sql<string>`max(${localDay(appointments.startsAt)})` })
      .from(appointments).innerJoin(patientProfiles, joinPatient)
      .where(and(inOrg, own, eq(appointments.status, 'no_show'), eq(patientProfiles.isActive, true), gte(appointments.startsAt, new Date(now.getTime() - LOOKBACK_ABSENCE_DAYS * DAY)),
        // Déjà recontacté : un rendez-vous a été repris depuis.
        sql`not exists (select 1 from appointments upcoming where upcoming.organization_id = ${appointments.organizationId} and upcoming.patient_id = ${appointments.patientId} and upcoming.status = 'scheduled' and upcoming.starts_at > ${appointments.startsAt})`))
      .groupBy(appointments.patientId, patientProfiles.id).orderBy(sql`max(${appointments.startsAt}) desc`).limit(5),
    db.selectDistinctOn([appointments.appointmentTypeId], { typeId: appointments.appointmentTypeId, amount: invoiceLines.unitPrice, vatRate: invoiceLines.taxRate })
      .from(invoices)
      .innerJoin(appointments, and(eq(appointments.id, invoices.appointmentId), eq(appointments.organizationId, invoices.organizationId)))
      .innerJoin(invoiceLines, and(eq(invoiceLines.invoiceId, invoices.id), eq(invoiceLines.organizationId, invoices.organizationId), eq(invoiceLines.position, 0)))
      .where(and(eq(invoices.organizationId, organizationId), ne(invoices.status, 'cancelled')))
      .orderBy(appointments.appointmentTypeId, desc(invoices.createdAt)),
    db.select({ id: sessionPackages.id, patientId: sessionPackages.patientId, patientName, label: sessionPackages.label, total: sessionPackages.totalSessions, used: usedSessions })
      .from(sessionPackages)
      .innerJoin(patientProfiles, and(eq(patientProfiles.id, sessionPackages.patientId), eq(patientProfiles.organizationId, sessionPackages.organizationId), eq(patientProfiles.isActive, true)))
      .where(and(eq(sessionPackages.organizationId, organizationId), eq(sessionPackages.status, 'active')))
      .orderBy(asc(sessionPackages.createdAt), asc(sessionPackages.id)),
  ]));

  // Le plus ancien forfait encore ouvert est décompté en premier.
  const packages = packageRows.map((row) => ({ ...row, remaining: row.total - row.used }));
  const available = new Map<string, (typeof packages)[number]>();
  const balance = new Map<string, number>();
  for (const item of packages) {
    balance.set(item.patientId, (balance.get(item.patientId) ?? 0) + item.remaining);
    if (item.remaining > 0 && !available.has(item.patientId)) available.set(item.patientId, item);
  }
  // Une ligne par patient : son forfait le plus récent.
  const toRenew = [...new Map(packages.filter((item) => (balance.get(item.patientId) ?? 0) <= 1).map((item) => [item.patientId, item])).values()];

  const today: PracticeDaySession[] = [];
  const toClose: PracticeDaySession[] = [];
  for (const row of sessionRows) {
    const mine = row.practitionerId === practitionerId;
    const usable = row.packageId || row.invoiceId ? undefined : available.get(row.patientId);
    const start = formatUtcToLocal(row.startsAt, row.timezone);
    const session: PracticeDaySession = {
      id: row.id, patientId: row.patientId, patientName: row.patientName, practitionerName: row.practitionerName,
      typeId: row.typeId, typeName: row.typeName, place: row.roomName ? `${row.locationName} (${row.roomName})` : row.locationName,
      localDate: start.localDate, localStart: start.localTime.slice(0, 5), localEnd: formatUtcToLocal(row.endsAt, row.timezone).localTime.slice(0, 5),
      state: sessionState({ status: row.status, startsAt: row.startsAt, hasEncounter: row.encounterId !== null, mine }, now), mine,
      note: mine ? row.note ?? 'none' : null,
      invoice: row.invoiceId && row.invoiceNumber ? { id: row.invoiceId, number: row.invoiceNumber, paid: row.invoiceStatus === 'paid' } : null,
      package: usable ? { id: usable.id, label: usable.label, remaining: usable.remaining, total: usable.total } : null,
      countedInPackage: row.packageId !== null,
    };
    if (row.isToday) today.push(session);
    else if (session.state === 'to_close') toClose.push(session);
  }
  const todayIso = now.toISOString().slice(0, 10);
  return {
    isPractitioner: practitionerId !== null,
    today,
    toClose,
    notesToWrite: noteRows.map((row) => ({ patientId: row.patientId, patientName: row.patientName, date: row.occurredAt.toISOString(), draft: row.draft })),
    unpaid: {
      count: unpaidTotal[0]?.count ?? 0,
      total: unpaidTotal[0]?.total ?? 0,
      oldest: unpaidRows.map((row) => {
        const due = (row.dueDate ?? row.date).slice(0, 10);
        return { id: row.id, number: row.number, name: row.name, due, amount: Number(row.amount), late: due < todayIso };
      }),
    },
    toCallBack: absenceRows,
    toRenew: toRenew.map((item) => ({ packageId: item.id, patientId: item.patientId, patientName: item.patientName, label: item.label, remaining: item.remaining })),
    prices: Object.fromEntries(priceRows.map((row) => [row.typeId, { amount: Number(row.amount), vatRate: Number(row.vatRate) }])),
  };
}

/**
 * Clôture d'une séance en une seule transaction : présence, note, facture,
 * règlement et prochain rendez-vous. Si une étape est refusée (créneau pris…),
 * rien n'est enregistré. Rejouable : ce qui existe déjà n'est pas recréé.
 */
export async function closeSession(
  context: { organizationId: string; practitionerId: string; userId: string },
  rawInput: CloseSessionInput,
): Promise<{ invoiceId: string | null; nextCount: number; skipped: SkippedSession[] }> {
  const input = closeSessionSchema.parse(rawInput);
  const { organizationId, practitionerId, userId } = context;

  return db.transaction(async (tx) => {
    // Verrou : deux clics simultanés ne créent ni deux séances ni deux factures.
    const [appointment] = await tx.select({
      id: appointments.id, patientId: appointments.patientId, startsAt: appointments.startsAt, status: appointments.status,
      appointmentTypeId: appointments.appointmentTypeId, locationId: appointments.locationId, roomId: appointments.roomId, packageId: appointments.packageId,
    }).from(appointments)
      .where(and(eq(appointments.id, input.appointmentId), eq(appointments.organizationId, organizationId), eq(appointments.practitionerId, practitionerId)))
      .limit(1).for('update');
    if (!appointment) throw new AppError('Séance introuvable dans votre agenda.', 404, 'APPOINTMENT_NOT_FOUND');
    if (appointment.status !== 'scheduled') throw new AppError('Cette séance est annulée ou marquée absente.', 409, 'APPOINTMENT_NOT_ELIGIBLE');
    if (appointment.startsAt.getTime() > Date.now()) throw new AppError('Cette séance n’a pas encore commencé.', 409, 'APPOINTMENT_NOT_STARTED');
    const { patientId } = appointment;

    const [existing] = await tx.select({ id: clinicalEncounters.id }).from(clinicalEncounters)
      .where(and(eq(clinicalEncounters.organizationId, organizationId), eq(clinicalEncounters.appointmentId, appointment.id))).limit(1);
    let encounterId = existing?.id;
    if (!encounterId) {
      const [active] = await tx.select({ id: careEpisodes.id }).from(careEpisodes)
        .where(and(eq(careEpisodes.organizationId, organizationId), eq(careEpisodes.patientId, patientId), eq(careEpisodes.practitionerId, practitionerId), eq(careEpisodes.status, 'active')))
        .orderBy(desc(careEpisodes.startedAt), asc(careEpisodes.id)).limit(1);
      const careEpisodeId = active?.id ?? (await clinicalRecordService.createCareEpisode(organizationId, patientId, practitionerId, { title: 'Suivi en cours' })).id;
      encounterId = (await clinicalRecordService.createClinicalEncounter(organizationId, patientId, practitionerId, {
        careEpisodeId, occurredAt: appointment.startsAt.toISOString(), appointmentId: appointment.id,
      })).id;
    }

    if (input.note) {
      const note = await clinicalRecordService.createClinicalNote(organizationId, patientId, practitionerId, { encounterId, content: input.note.content });
      if (input.note.final) await clinicalRecordService.finalizeClinicalNote(organizationId, patientId, practitionerId, note.id);
    }

    if (input.packageId) await consumeSessionPackage(organizationId, appointment.id, input.packageId);

    let invoiceId: string | null = null;
    if (input.invoice) {
      if (appointment.packageId) throw new AppError('Cette séance est déjà décomptée d’un forfait.', 409, 'SESSION_ALREADY_COUNTED');
      const [billed] = await tx.select({ number: invoices.number }).from(invoices)
        .where(and(eq(invoices.organizationId, organizationId), eq(invoices.appointmentId, appointment.id), ne(invoices.status, 'cancelled'))).limit(1);
      if (billed) throw new AppError(`Cette séance est déjà facturée (${billed.number}).`, 409, 'SESSION_ALREADY_BILLED');
      const today = new Date().toISOString().slice(0, 10);
      const invoice = await patientBillingService.createPatientInvoice(organizationId, practitionerId, userId, {
        patientId, appointmentId: appointment.id, dueDate: today,
        lines: [{ description: input.invoice.description, quantity: 1, unitPrice: input.invoice.amount, vatRate: input.invoice.vatRate }],
      });
      invoiceId = invoice.id;
      if (input.invoice.paidWith) await invoiceService.recordManualPayment(invoiceId, organizationId, userId, { paidOn: today, method: input.invoice.paidWith });
    }

    let nextCount = 0;
    let skipped: SkippedSession[] = [];
    if (input.next) {
      const { count, ...slot } = input.next;
      const next = { patientId, practitionerId, appointmentTypeId: appointment.appointmentTypeId, locationId: appointment.locationId, roomId: appointment.roomId, ...slot };
      if (count > 1) {
        ({ createdCount: nextCount, skipped } = await schedulingService.createAppointmentSeries(organizationId, userId, next, { everyWeeks: 1, count }));
      } else {
        await schedulingService.createAppointment(organizationId, userId, next);
        nextCount = 1;
      }
    }
    return { invoiceId, nextCount, skipped };
  });
}

/** Absence constatée, décomptée du forfait si le praticien le demande. */
export async function markSessionAbsent(
  context: { organizationId: string; userId: string },
  input: { appointmentId: string; packageId: string | null },
): Promise<void> {
  await db.transaction(async () => {
    if (input.packageId) await consumeSessionPackage(context.organizationId, input.appointmentId, input.packageId);
    await schedulingService.markAppointmentNoShow(context.organizationId, context.userId, input.appointmentId);
  });
}
