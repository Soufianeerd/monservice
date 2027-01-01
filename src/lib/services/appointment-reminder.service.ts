import { db } from '@/lib/db/server';
import {
  appointments,
  practiceLocations,
  practiceRooms,
  practicePractitioners,
  patientProfiles,
  patientRepresentatives,
  patientRepresentativeLinks,
  organizations,
  appointmentReminderDeliveries,
} from '@/lib/db/schema';
import { eq, and, gte, lte } from 'drizzle-orm';
import { createHash, randomUUID } from 'crypto';
import { sendEmail, isEmailConfigured } from '@/lib/email';
import { escapeHtml } from '@/lib/email/templates';
import { REMINDER_OFFSETS_MINUTES } from '@/lib/reminders/types';

export interface ProcessRemindersResult {
  processed: number;
  sent: number;
  skipped: number;
  errors: number;
}

/** Fenêtre d'un passage. Plus large qu'une heure : la tâche passe chaque heure, parfois en retard. */
export function reminderWindow(offsetMinutes: number, now: Date): { start: Date; end: Date } {
  const marginMinutes = offsetMinutes >= 1440 ? 45 : 35;
  return {
    start: new Date(now.getTime() + (offsetMinutes - marginMinutes) * 60_000),
    end: new Date(now.getTime() + (offsetMinutes + marginMinutes) * 60_000),
  };
}

/** Jour du rendez-vous vu depuis son fuseau : « aujourd’hui », « demain » ou la date. */
export function reminderDayLabel(now: Date, startsAt: Date, timeZone: string): string {
  const day = (date: Date) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(date));
  const days = Math.round((day(startsAt) - day(now)) / 86_400_000);
  if (days === 0) return 'aujourd’hui';
  if (days === 1) return 'demain';
  return `le ${new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(startsAt)}`;
}

export class AppointmentReminderService {
  /**
   * Scanne et envoie les rappels par email pour les rendez-vous à venir (24h et 2h).
   * Protégé contre les doublons via la contrainte unique sur appointmentReminderDeliveries.
   */
  async processAppointmentReminders(options?: {
    organizationId?: string;
    now?: Date;
  }): Promise<ProcessRemindersResult> {
    const now = options?.now || new Date();
    const result: ProcessRemindersResult = {
      processed: 0,
      sent: 0,
      skipped: 0,
      errors: 0,
    };

    for (const offsetMinutes of REMINDER_OFFSETS_MINUTES) {
      const { start: windowStart, end: windowEnd } = reminderWindow(offsetMinutes, now);

      const conditions = [
        eq(appointments.status, 'scheduled'),
        gte(appointments.startsAt, windowStart),
        lte(appointments.startsAt, windowEnd),
      ];

      if (options?.organizationId) {
        conditions.push(eq(appointments.organizationId, options.organizationId));
      }

      const matchingAppointments = await db
        .select({
          appointment: { id: appointments.id, organizationId: appointments.organizationId, startsAt: appointments.startsAt, timezone: appointments.timezone },
          patient: { id: patientProfiles.id, email: patientProfiles.email, usedFirstName: patientProfiles.usedFirstName, firstBirthName: patientProfiles.firstBirthName, usedName: patientProfiles.usedName, birthName: patientProfiles.birthName },
          location: { name: practiceLocations.name, address: practiceLocations.address, city: practiceLocations.city },
          room: { name: practiceRooms.name },
          practitioner: { displayName: practicePractitioners.displayName },
          org: { name: organizations.name, email: organizations.email },
        })
        .from(appointments)
        .innerJoin(
          patientProfiles,
          and(
            eq(patientProfiles.id, appointments.patientId),
            eq(patientProfiles.organizationId, appointments.organizationId),
          ),
        )
        .innerJoin(
          practiceLocations,
          and(
            eq(practiceLocations.id, appointments.locationId),
            eq(practiceLocations.organizationId, appointments.organizationId),
          ),
        )
        .leftJoin(
          practiceRooms,
          and(
            eq(practiceRooms.id, appointments.roomId),
            eq(practiceRooms.organizationId, appointments.organizationId),
          ),
        )
        .innerJoin(
          practicePractitioners,
          and(
            eq(practicePractitioners.id, appointments.practitionerId),
            eq(practicePractitioners.organizationId, appointments.organizationId),
          ),
        )
        .innerJoin(organizations, eq(organizations.id, appointments.organizationId))
        .where(and(...conditions));

      for (const row of matchingAppointments) {
        result.processed++;

        // 1. Determine recipient email (patient or representative)
        let recipientEmail = row.patient.email;
        let recipientName = `${row.patient.usedFirstName || row.patient.firstBirthName} ${row.patient.usedName || row.patient.birthName}`.trim();

        if (!recipientEmail) {
          // Check for active representative with billing or legal contact
          const repLinks = await db
            .select({
              rep: { email: patientRepresentatives.email, firstName: patientRepresentatives.firstName, lastName: patientRepresentatives.lastName },
            })
            .from(patientRepresentativeLinks)
            .innerJoin(
              patientRepresentatives,
              and(
                eq(patientRepresentatives.id, patientRepresentativeLinks.representativeId),
                eq(patientRepresentatives.organizationId, row.appointment.organizationId),
              ),
            )
            .where(
              and(
                eq(patientRepresentativeLinks.patientId, row.patient.id),
                eq(patientRepresentativeLinks.organizationId, row.appointment.organizationId),
                eq(patientRepresentativeLinks.isActive, true),
                eq(patientRepresentatives.isActive, true),
              ),
            );

          const validRep = repLinks.find((r) => r.rep.email);
          if (validRep) {
            recipientEmail = validRep.rep.email;
            recipientName = `${validRep.rep.firstName} ${validRep.rep.lastName}`.trim();
          }
        }

        if (!recipientEmail) {
          result.skipped++;
          continue;
        }

        // 2. Compute pseudonymized email hash
        const emailHash = createHash('sha256').update(recipientEmail.trim().toLowerCase()).digest('hex');

        // 3. Atomic claim-before-send: reserve delivery slot as 'pending'
        const deliveryId = randomUUID();
        const [claimed] = await db
          .insert(appointmentReminderDeliveries)
          .values({
            id: deliveryId,
            organizationId: row.appointment.organizationId,
            appointmentId: row.appointment.id,
            channel: 'email',
            offsetMinutes,
            recipientEmailHash: emailHash,
            sentAt: null,
            status: 'pending',
            providerMessageId: null,
          })
          .onConflictDoNothing({
            target: [
              appointmentReminderDeliveries.appointmentId,
              appointmentReminderDeliveries.channel,
              appointmentReminderDeliveries.offsetMinutes,
            ],
          })
          .returning({ id: appointmentReminderDeliveries.id });

        if (!claimed) {
          result.skipped++;
          continue;
        }

        if (!isEmailConfigured()) {
          await db
            .update(appointmentReminderDeliveries)
            .set({
              status: 'failed',
              sentAt: null,
              providerMessageId: 'email-not-configured',
            })
            .where(eq(appointmentReminderDeliveries.id, deliveryId));
          result.skipped++;
          continue;
        }

        // 4. Message volontairement neutre : le type de séance peut révéler un
        // état de santé et n'a pas sa place dans un e-mail.
        const timeZone = row.appointment.timezone || 'Europe/Paris';
        const startsAt = new Date(row.appointment.startsAt);
        const dateStr = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone }).format(startsAt);
        const dayLabel = reminderDayLabel(now, startsAt, timeZone);
        const subject = `Rappel : votre rendez-vous ${dayLabel} - ${row.org.name}`;
        const locationDetails = [row.location.name, row.location.address, row.location.city, row.room?.name]
          .filter(Boolean)
          .join(', ');
        const contact = row.org.email ? 'répondez à cet e-mail au plus vite' : 'prévenez votre praticien au plus vite';

        const html = `
          <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #0f766e;">Rappel de votre rendez-vous</h2>
            <p>Bonjour ${escapeHtml(recipientName)},</p>
            <p>Nous vous rappelons votre rendez-vous prévu ${dayLabel} :</p>
            <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 16px; margin: 20px 0; border-radius: 4px;">
              <p style="margin: 0 0 8px 0;"><strong>Date et heure :</strong> ${dateStr}</p>
              <p style="margin: 0 0 8px 0;"><strong>Praticien :</strong> ${escapeHtml(row.practitioner.displayName)}</p>
              <p style="margin: 0;"><strong>Lieu :</strong> ${escapeHtml(locationDetails)}</p>
            </div>
            <p style="color: #64748b; font-size: 14px;">En cas d'empêchement, ${contact}.</p>
            <p style="margin-top: 24px; color: #334155;">Bien cordialement,<br /><strong>${escapeHtml(row.org.name)}</strong></p>
          </div>
        `;

        const text = `Bonjour ${recipientName},\n\nNous vous rappelons votre rendez-vous prévu ${dayLabel}.\nDate et heure : ${dateStr}\nPraticien : ${row.practitioner.displayName}\nLieu : ${locationDetails}\n\nEn cas d'empêchement, ${contact}.\n\nCordialement,\n${row.org.name}`;

        try {
          const sendResult = await sendEmail({
            to: recipientEmail,
            subject,
            html,
            text,
            onBehalfOf: row.org.name,
            ...(row.org.email ? { replyTo: row.org.email } : {}),
            tag: 'appointment.reminder',
          });
          // `sendEmail` signale un refus sans lever d'erreur.
          if (!sendResult.sent) throw new Error(sendResult.error || 'Envoi refusé');

          await db
            .update(appointmentReminderDeliveries)
            .set({
              status: 'sent',
              sentAt: new Date(),
              providerMessageId: sendResult.id || null,
            })
            .where(eq(appointmentReminderDeliveries.id, deliveryId));

          result.sent++;
        } catch {
          result.errors++;
          console.error('[AppointmentReminderService] Error sending reminder for appointment ID:', row.appointment.id);

          try {
            await db
              .update(appointmentReminderDeliveries)
              .set({
                status: 'failed',
                sentAt: null,
              })
              .where(eq(appointmentReminderDeliveries.id, deliveryId));
          } catch {
            // Ignore insertion failure on failed attempts
          }
        }
      }
    }

    return result;
  }
}

export const appointmentReminderService = new AppointmentReminderService();
