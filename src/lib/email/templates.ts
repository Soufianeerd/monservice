import 'server-only';

/**
 * Gabarits d'e-mails transactionnels.
 *
 * Contraintes volontaires :
 *  - HTML en tableaux et styles en ligne : c'est ce que comprennent Outlook et
 *    les clients de messagerie, pas le CSS moderne ;
 *  - aucune image distante bloquante ;
 *  - un seul appel à l'action, clairement identifiable ;
 *  - aucune donnée sensible dans le corps du message (un e-mail transite et se
 *    stocke en clair).
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatAmount(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat('fr-FR').format(d);
}

function layout(options: { title: string; body: string; ctaLabel?: string; ctaUrl?: string }) {
  const cta =
    options.ctaLabel && options.ctaUrl
      ? `<tr><td style="padding:24px 0;">
           <a href="${options.ctaUrl}"
              style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 24px;
                     border-radius:6px;display:inline-block;font-weight:600;font-size:15px;">
             ${escapeHtml(options.ctaLabel)}
           </a>
         </td></tr>`
      : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
             style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
        <tr><td style="font-size:20px;font-weight:700;color:#111827;padding-bottom:16px;">
          ${escapeHtml(options.title)}
        </td></tr>
        <tr><td style="font-size:15px;line-height:1.6;color:#374151;">
          ${options.body}
        </td></tr>
        ${cta}
        <tr><td style="padding-top:24px;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;">
          Envoyé par MonService.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function quoteSentTemplate(params: {
  clientName: string;
  organizationName: string;
  quoteNumber: string;
  totalTTC: number;
  /** Lien de consultation ; absent en V1 (le devis est joint en PDF). */
  url?: string;
  message?: string;
}) {
  return {
    subject: `Devis ${params.quoteNumber} de ${params.organizationName}`,
    html: layout({
      title: `Votre devis ${escapeHtml(params.quoteNumber)}`,
      body: `
        <p>Bonjour ${escapeHtml(params.clientName)},</p>
        <p><strong>${escapeHtml(params.organizationName)}</strong> vous a adressé un devis
           d'un montant de <strong>${formatAmount(params.totalTTC)} TTC</strong>.</p>
        ${params.message ? `<p style="background:#f9fafb;padding:12px;border-radius:6px;">${escapeHtml(params.message)}</p>` : ''}
        ${params.url ? '' : '<p>Le devis est joint à cet e-mail au format PDF. Pour l’accepter, répondez simplement à ce message.</p>'}
      `,
      ctaLabel: params.url ? 'Consulter le devis' : undefined,
      ctaUrl: params.url,
    }),
  };
}

export function invoiceSentTemplate(params: {
  clientName: string;
  organizationName: string;
  invoiceNumber: string;
  totalTTC: number;
  dueDate?: string | null;
  /** Lien de consultation ; absent en V1 (la facture est jointe en PDF). */
  url?: string;
  paymentDetails?: string | null;
}) {
  return {
    subject: `Facture ${params.invoiceNumber} de ${params.organizationName}`,
    html: layout({
      title: `Votre facture ${escapeHtml(params.invoiceNumber)}`,
      body: `
        <p>Bonjour ${escapeHtml(params.clientName)},</p>
        <p>Veuillez trouver votre facture d'un montant de
           <strong>${formatAmount(params.totalTTC)} TTC</strong>.</p>
        ${params.dueDate ? `<p>Échéance de paiement : <strong>${formatDate(params.dueDate)}</strong>.</p>` : ''}
        ${params.paymentDetails?.trim() ? `<p><strong>Coordonnées de règlement</strong><br>${escapeHtml(params.paymentDetails.trim())}</p>` : ''}
        ${params.url ? '' : '<p>La facture est jointe à cet e-mail au format PDF.</p>'}
      `,
      ctaLabel: params.url ? 'Consulter et régler la facture' : undefined,
      ctaUrl: params.url,
    }),
  };
}

export function invoiceReminderTemplate(params: {
  clientName: string;
  organizationName: string;
  invoiceNumber: string;
  amount: number;
  dueDate: string;
  daysOverdue: number;
  level: 1 | 2 | 3;
  paymentDetails?: string | null;
}) {
  // Ton mesuré : une relance automatique trop sèche abîme la relation
  // commerciale de l'utilisateur avec son propre client. Aucun lien : les
  // espaces clients sont fermés en V1, le client répond directement au
  // professionnel (adresse de réponse).
  const opening =
    params.level === 1
      ? 'Sauf erreur de notre part, nous n’avons pas encore reçu le règlement de la facture'
      : params.level === 2
        ? 'Nous revenons vers vous au sujet de la facture'
        : 'Malgré nos précédents rappels, nous restons sans règlement de la facture';
  const details = params.paymentDetails?.trim()
    ? `<p style="font-size:14px;color:#374151;"><strong>Coordonnées de règlement</strong><br>${escapeHtml(params.paymentDetails.trim()).replace(/\n/g, '<br>')}</p>`
    : '';

  return {
    subject: params.level === 3
      ? `Dernier rappel — facture ${params.invoiceNumber}`
      : `Rappel — facture ${params.invoiceNumber}`,
    html: layout({
      title: params.level === 3 ? 'Dernier rappel de règlement' : 'Rappel de règlement',
      body: `
        <p>Bonjour ${escapeHtml(params.clientName)},</p>
        <p>${opening} <strong>${escapeHtml(params.invoiceNumber)}</strong>
           de ${escapeHtml(params.organizationName)}, d'un montant de <strong>${formatAmount(params.amount)} TTC</strong>,
           échue depuis le ${formatDate(params.dueDate)} (${params.daysOverdue} jour${params.daysOverdue > 1 ? 's' : ''}).</p>
        ${details}
        <p>Si le règlement a déjà été effectué, merci de ne pas tenir compte de ce message. Pour toute question, répondez simplement à cet e-mail.</p>
      `,
    }),
  };
}

export function quoteFollowupTemplate(params: {
  clientName: string;
  organizationName: string;
  quoteNumber: string;
  amount: number;
  sentOn: string;
}) {
  return {
    subject: `Votre devis ${params.quoteNumber} — ${params.organizationName}`,
    html: layout({
      title: 'Avez-vous pu étudier notre devis ?',
      body: `
        <p>Bonjour ${escapeHtml(params.clientName)},</p>
        <p>Le ${formatDate(params.sentOn)}, ${escapeHtml(params.organizationName)} vous a adressé le devis
           <strong>${escapeHtml(params.quoteNumber)}</strong> d'un montant de <strong>${formatAmount(params.amount)} TTC</strong>.</p>
        <p>Avez-vous des questions ou souhaitez-vous l'ajuster ? Répondez simplement à cet e-mail : votre demande arrivera directement chez ${escapeHtml(params.organizationName)}.</p>
      `,
    }),
  };
}

export function reviewRequestTemplate(params: {
  clientName: string;
  organizationName: string;
  url: string;
}) {
  return {
    subject: `Votre avis sur ${params.organizationName}`,
    html: layout({
      title: 'Comment s’est passée la prestation ?',
      body: `
        <p>Bonjour ${escapeHtml(params.clientName)},</p>
        <p>Merci d'avoir fait confiance à ${escapeHtml(params.organizationName)}. Votre avis aide d'autres clients à choisir, et l'entreprise à s'améliorer.</p>
        <p>Cela prend moins d'une minute, sans création de compte. Le lien est personnel, valable 30 jours et ne sert qu'une fois.</p>
      `,
      ctaLabel: 'Donner mon avis',
      ctaUrl: params.url,
    }),
  };
}

export function dataExportTemplate(params: { name: string; url: string }) {
  return {
    subject: 'Export de vos données personnelles',
    html: layout({
      title: 'Vos données sont prêtes',
      body: `
        <p>Bonjour ${escapeHtml(params.name)},</p>
        <p>L'export de vos données personnelles, demandé au titre du RGPD, est disponible.</p>
        <p>Ce lien expire dans 24 heures.</p>
      `,
      ctaLabel: 'Télécharger mes données',
      ctaUrl: params.url,
    }),
  };
}

export function accountDeletionTemplate(params: { name: string; deletionDate: string }) {
  return {
    subject: 'Confirmation de suppression de votre compte',
    html: layout({
      title: 'Votre compte a été supprimé',
      body: `
        <p>Bonjour ${escapeHtml(params.name)},</p>
        <p>Votre compte MonService a été supprimé le ${formatDate(params.deletionDate)}.</p>
        <p>Vos données personnelles ont été effacées ou anonymisées. Les documents
           comptables (factures) sont conservés de façon anonymisée pendant 10 ans,
           conformément aux obligations légales de conservation.</p>
      `,
    }),
  };
}

export function clientPortalInvitationTemplate(params: {
  clientName: string;
  organizationName: string;
  url: string;
  expiresAt: string;
}) {
  return {
    subject: `${params.organizationName} vous invite à votre espace client`,
    html: layout({
      title: 'Votre espace client',
      body: `<p>Bonjour ${escapeHtml(params.clientName)},</p>
        <p>${escapeHtml(params.organizationName)} vous invite à suivre vos devis, factures et interventions dans votre espace client MonService.</p>
        <p>Connectez-vous ou créez votre compte avec <strong>cette adresse e-mail</strong>, puis acceptez l'invitation. Le lien est valable jusqu'au ${formatDate(params.expiresAt)} et ne sert qu'une fois.</p>
        <p style="font-size:13px;color:#6b7280;">Si vous n'attendiez pas cette invitation, ignorez simplement ce message.</p>`,
      ctaLabel: 'Accepter l’invitation',
      ctaUrl: params.url,
    }),
  };
}

export function teamInvitationTemplate(params: {
  organizationName: string;
  inviterName: string;
  roleLabel: string;
  url: string;
  expiresAt: string;
}) {
  return {
    subject: `${params.organizationName} vous invite à rejoindre son espace MonService`,
    html: layout({
      title: 'Rejoindre une équipe',
      body: `<p>Bonjour,</p>
        <p>${escapeHtml(params.inviterName)} vous invite à rejoindre ${escapeHtml(params.organizationName)} sur MonService, en tant que ${escapeHtml(params.roleLabel.toLowerCase())}.</p>
        <p>Créez votre compte ou connectez-vous avec <strong>cette adresse e-mail</strong>, puis acceptez l'invitation. Le lien est valable jusqu'au ${formatDate(params.expiresAt)} et ne sert qu'une fois.</p>
        <p style="font-size:13px;color:#6b7280;">Si vous n'attendiez pas cette invitation, ignorez simplement ce message.</p>`,
      ctaLabel: 'Rejoindre l’équipe',
      ctaUrl: params.url,
    }),
  };
}
