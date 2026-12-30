'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { markSessionAbsentAction } from '@/app/actions/practice-day.actions';
import { askConfirm } from '@/components/ui/ConfirmDialog';
import { useCareVocabulary } from '@/hooks/useCareVocabulary';
import { remainingLabel } from '@/lib/packages/types';
import type { PracticeDay, PracticeDaySession } from '@/lib/practice-day/types';
import { CloseSessionDialog } from './CloseSessionDialog';

const dayLabel = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const button = 'inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-medium disabled:opacity-50';

function Status({ session }: { session: PracticeDaySession }) {
  const t = useCareVocabulary();
  if (session.state === 'no_show') return <span className="text-sm font-medium text-amber-800">{t('Patient absent')}{session.countedInPackage ? ', séance décomptée' : ''}</span>;
  if (session.state !== 'done') return null;
  const missing = session.mine ? [session.note === 'none' && 'note à écrire', session.note === 'draft' && 'note à terminer', !session.invoice && !session.countedInPackage && 'pas de facture'].filter(Boolean) : [];
  return <span className="text-sm text-gray-600"><span className="font-medium text-emerald-800">Terminée</span>{session.countedInPackage && ', forfait'}{session.invoice && `, ${session.invoice.paid ? 'réglée' : 'à encaisser'}`}{missing.length > 0 && `, ${missing.join(', ')}`}</span>;
}

/** Séances du jour et séances oubliées, avec leur clôture sans changer d'écran. */
export default function PracticeDayBoard({ day }: { day: PracticeDay }) {
  const t = useCareVocabulary();
  const router = useRouter();
  const [open, setOpen] = useState<PracticeDaySession | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  async function markAbsent(session: PracticeDaySession) {
    if (!await askConfirm(t(`${session.patientName} n’est pas venu ? Cette séance ne pourra plus être terminée.`), { title: 'Marquer absent', confirmLabel: 'Marquer absent' })) return;
    const packageId = session.package && await askConfirm(`Forfait « ${session.package.label} », ${remainingLabel(session.package.remaining, session.package.total)}. Décompter cette séance manquée ?`, { title: 'Décompter du forfait ?', confirmLabel: 'Décompter', cancelLabel: 'Ne pas décompter' }) ? session.package.id : null;
    startTransition(async () => {
      const result = await markSessionAbsentAction({ appointmentId: session.id, packageId }).catch(() => ({ ok: false as const, error: 'Connexion interrompue. Actualisez la page.' }));
      setMessage(result.ok ? { text: packageId ? 'Absence enregistrée, séance décomptée.' : 'Absence enregistrée.', error: false } : { text: result.error, error: true });
      router.refresh();
    });
  }

  const row = (session: PracticeDaySession, withDate: boolean) => {
    const canComplete = session.mine && session.state === 'done' && (session.note === 'none' || (!session.invoice && !session.countedInPackage));
    return (
      <li key={session.id} data-testid="day-session" data-state={session.state} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
        <p className="w-28 shrink-0 font-medium tabular-nums text-gray-900">
          {withDate && <span className="block text-sm text-gray-600">{dayLabel(session.localDate)}</span>}
          {session.localStart} – {session.localEnd}
        </p>
        <div className="min-w-0 flex-1">
          <Link href={`/patients/${session.patientId}`} className="font-medium text-gray-900 hover:underline">{session.patientName}</Link>
          <p className="text-sm text-gray-600">{session.typeName}{day.isPractitioner ? '' : `, ${session.practitionerName}`}, {session.place}</p>
          <Status session={session} />
        </div>
        {session.state === 'to_close' && <div className="flex gap-2">
          <button type="button" disabled={pending} onClick={() => void markAbsent(session)} className={`${button} flex-1 border border-gray-300 text-gray-800 hover:bg-gray-50 sm:flex-none`}>Absent</button>
          <button type="button" disabled={pending} onClick={() => setOpen(session)} className={`${button} flex-1 bg-indigo-600 text-white hover:bg-indigo-700 sm:flex-none`}>Terminer</button>
        </div>}
        {canComplete && <button type="button" onClick={() => setOpen(session)} className={`${button} border border-gray-300 text-gray-800 hover:bg-gray-50`}>Compléter</button>}
      </li>
    );
  };

  return (
    <>
      <p role="status" className={message ? `rounded-md px-4 py-3 text-sm ${message.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-900'}` : 'sr-only'}>{message?.text}</p>

      <section data-testid="practice-day" data-guide="dashboard-day" data-guide-title="Séances du jour" data-guide-text="Chaque séance se termine ici : présence, note, facture, règlement et prochain rendez-vous." className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <h2 className="border-b border-gray-100 px-5 py-4 text-lg font-semibold text-gray-900">
          {day.isPractitioner ? 'Vos séances' : 'Séances du cabinet'}{day.today.length > 0 && <span className="ml-2 text-base font-normal text-gray-600">{day.today.length}</span>}
        </h2>
        {day.today.length > 0
          ? <ul className="divide-y divide-gray-100">{day.today.map((session) => row(session, false))}</ul>
          : <p className="px-5 py-8 text-center text-gray-600">Aucune séance aujourd’hui. <Link href="/agenda/calendrier" className="font-medium text-indigo-700 underline underline-offset-2">Ouvrir l’agenda</Link></p>}
      </section>

      {day.toClose.length > 0 && <section data-testid="sessions-to-close" className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">Séances passées à terminer</h2>
          <p className="text-sm text-gray-600">{t('Confirmez la présence ou l’absence du patient.')}</p>
        </div>
        <ul className="divide-y divide-gray-100">{day.toClose.map((session) => row(session, true))}</ul>
      </section>}

      {open && <CloseSessionDialog
        key={open.id}
        session={open}
        price={day.prices[open.typeId]}
        onClose={() => setOpen(null)}
        onDone={(text) => { setOpen(null); setMessage({ text, error: false }); router.refresh(); }}
      />}
    </>
  );
}
