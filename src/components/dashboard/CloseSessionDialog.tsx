'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { closeSessionAction } from '@/app/actions/practice-day.actions';
import { ModalOverlay } from '@/components/ui/ModalOverlay';
import { useCareVocabulary } from '@/hooks/useCareVocabulary';
import { MANUAL_PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type ManualPaymentMethod } from '@/lib/growth/payment';
import { addWeeks, describeSkipped, MAX_SERIES_SESSIONS } from '@/lib/scheduling/series';
import { remainingLabel } from '@/lib/packages/types';
import { type CloseSessionInput, type PracticeDaySession } from '@/lib/practice-day/types';

type VatRate = NonNullable<CloseSessionInput['invoice']>['vatRate'];
const VAT_RATES: readonly VatRate[] = [0, 5.5, 10, 20];
const isVatRate = (value: number): value is VatRate => (VAT_RATES as readonly number[]).includes(value);
const money = (value: number) => value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const field = 'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none';

interface CloseSessionDialogProps {
  session: PracticeDaySession;
  price?: { amount: number; vatRate: number };
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Présence, note, facture, règlement et prochain rendez-vous, sans changer d'écran. */
export function CloseSessionDialog({ session, price, onClose, onDone }: CloseSessionDialogProps) {
  const t = useCareVocabulary();
  const id = useId();
  const alreadyPresent = session.state === 'done';
  const [note, setNote] = useState('');
  const [noteFinal, setNoteFinal] = useState(false);
  // Un forfait en cours est décompté d'office : c'est déjà payé.
  const [countPackage, setCountPackage] = useState(session.package !== null);
  const [bill, setBill] = useState(false);
  const [description, setDescription] = useState(session.typeName);
  const [amount, setAmount] = useState(price ? String(price.amount).replace('.', ',') : '');
  const [vatRate, setVatRate] = useState<VatRate>(price && isVatRate(price.vatRate) ? price.vatRate : 0);
  const [paidWith, setPaidWith] = useState<ManualPaymentMethod | ''>('');
  const [plan, setPlan] = useState(false);
  const [nextDate, setNextDate] = useState(addWeeks(session.localDate, 1));
  const [nextTime, setNextTime] = useState(session.localStart);
  const [nextCount, setNextCount] = useState('1');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const numericAmount = Number(amount.replace(/\s/g, '').replace(',', '.'));
  const total = Number.isFinite(numericAmount) && amount.trim() ? numericAmount * (1 + vatRate / 100) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (bill && !countPackage && total === null) {
      setError('Indiquez le montant de la facture.');
      return;
    }
    startTransition(async () => {
      try {
        const result = await closeSessionAction({
          appointmentId: session.id,
          note: note.trim() ? { content: note, final: noteFinal } : null,
          packageId: countPackage ? session.package?.id ?? null : null,
          invoice: bill && !countPackage ? { description, amount: numericAmount, vatRate, paidWith: paidWith || null } : null,
          next: plan ? { localDate: nextDate, localStartTime: nextTime, count: Number(nextCount) } : null,
        } satisfies CloseSessionInput);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        onDone([
          alreadyPresent ? 'Séance complétée' : 'Séance terminée',
          countPackage && session.package ? `forfait décompté, reste ${session.package.remaining - 1}` : null,
          result.invoiceId ? (paidWith ? 'facture réglée' : 'facture créée') : null,
          result.nextCount > 1 ? `${result.nextCount} rendez-vous pris` : result.nextCount === 1 ? 'prochain rendez-vous pris' : null,
        ].filter(Boolean).join(', ') + '.' + (result.skipped.length > 0 ? ` Non réservé : ${describeSkipped(result.skipped).join(' ; ')}.` : ''));
      } catch {
        setError('Connexion interrompue. Vérifiez la séance avant de recommencer.');
      }
    });
  }

  const nothingToAdd = alreadyPresent && !note.trim() && !bill && !plan && !countPackage;

  return (
    <ModalOverlay onClose={onClose} labelledBy={`${id}-title`} className="fixed inset-0 z-[60] m-0! flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <form onSubmit={submit} data-testid="close-session-dialog" className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-xl bg-white shadow-xl sm:rounded-xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold text-gray-900">{alreadyPresent ? 'Compléter la séance' : 'Terminer la séance'}</h2>
            <p className="text-sm text-gray-600">{session.patientName}, {session.typeName}, {session.localStart}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-md text-2xl leading-none text-gray-500 hover:bg-gray-100">&times;</button>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-4">
          {session.note === 'none' ? (
            <div>
              <label htmlFor={`${id}-note`} className="block text-sm font-medium text-gray-900">Note de séance</label>
              <textarea id={`${id}-note`} data-testid="close-note" value={note} onChange={(event) => setNote(event.target.value)} rows={4} maxLength={50000} className={field} />
              {note.trim() ? (
                <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={noteFinal} onChange={(event) => setNoteFinal(event.target.checked)} className="h-5 w-5 rounded" />
                  Note définitive (elle ne pourra plus être modifiée)
                </label>
              ) : <p className="mt-1 text-xs text-gray-600">Facultative : vous pourrez l’écrire plus tard.</p>}
            </div>
          ) : (
            <p className="text-sm text-gray-600">Note de séance déjà {session.note === 'draft' ? 'commencée, à terminer dans le dossier' : 'terminée'}.</p>
          )}

          {session.countedInPackage && <p className="text-sm text-gray-600">Séance déjà décomptée du forfait.</p>}
          {session.package && (
            <label className="flex min-h-11 items-center gap-2 border-t border-gray-200 pt-4 text-sm font-medium text-gray-900">
              <input type="checkbox" data-testid="close-package" checked={countPackage} onChange={(event) => setCountPackage(event.target.checked)} className="h-5 w-5 shrink-0 rounded" />
              <span>Décompter du forfait «&nbsp;{session.package.label}&nbsp;» <span className="font-normal text-gray-600">({remainingLabel(session.package.remaining, session.package.total)})</span></span>
            </label>
          )}

          {countPackage || session.countedInPackage ? null : session.invoice ? (
            <p className="text-sm text-gray-600">Déjà facturée : {session.invoice.number}{session.invoice.paid ? ', réglée' : ''}.</p>
          ) : (
            <fieldset className="border-t border-gray-200 pt-4">
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-gray-900">
                <input type="checkbox" data-testid="close-bill" checked={bill} onChange={(event) => setBill(event.target.checked)} className="h-5 w-5 rounded" />
                Créer la facture
              </label>
              {bill && <div className="mt-2 grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label htmlFor={`${id}-label`} className="block text-sm text-gray-700">Libellé</label>
                  <input id={`${id}-label`} required maxLength={255} value={description} onChange={(event) => setDescription(event.target.value)} className={field} />
                </div>
                <div>
                  <label htmlFor={`${id}-amount`} className="block text-sm text-gray-700">{vatRate ? 'Montant HT (€)' : 'Montant (€)'}</label>
                  <input id={`${id}-amount`} data-testid="close-amount" required inputMode="decimal" pattern="[0-9 ]+([.,][0-9]{1,2})?" title="Exemple : 45 ou 45,50" value={amount} onChange={(event) => setAmount(event.target.value)} className={field} />
                </div>
                <div>
                  <label htmlFor={`${id}-vat`} className="block text-sm text-gray-700">TVA</label>
                  <select id={`${id}-vat`} value={vatRate} onChange={(event) => { const next = Number(event.target.value); if (isVatRate(next)) setVatRate(next); }} className={field}>
                    {VAT_RATES.map((rate) => <option key={rate} value={rate}>{rate ? `${rate.toLocaleString('fr-FR')} %` : 'Sans TVA'}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label htmlFor={`${id}-paid`} className="block text-sm text-gray-700">Règlement</label>
                  <select id={`${id}-paid`} data-testid="close-paid" value={paidWith} onChange={(event) => setPaidWith(MANUAL_PAYMENT_METHODS.find((method) => method === event.target.value) ?? '')} className={field}>
                    <option value="">Pas encore réglé</option>
                    {MANUAL_PAYMENT_METHODS.map((method) => <option key={method} value={method}>Réglé : {PAYMENT_METHOD_LABELS[method].toLowerCase()}</option>)}
                  </select>
                </div>
                {total !== null && vatRate > 0 && <p className="col-span-2 text-sm text-gray-700">Total à payer : <strong>{money(total)}</strong></p>}
              </div>}
            </fieldset>
          )}

          <fieldset className="border-t border-gray-200 pt-4">
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-gray-900">
              <input type="checkbox" data-testid="close-plan" checked={plan} onChange={(event) => setPlan(event.target.checked)} className="h-5 w-5 rounded" />
              Prendre le prochain rendez-vous
            </label>
            {plan && <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${id}-date`} className="block text-sm text-gray-700">Date</label>
                <input id={`${id}-date`} data-testid="close-next-date" type="date" required value={nextDate} onChange={(event) => setNextDate(event.target.value)} className={field} />
              </div>
              <div>
                <label htmlFor={`${id}-time`} className="block text-sm text-gray-700">Heure</label>
                <input id={`${id}-time`} data-testid="close-next-time" type="time" required value={nextTime} onChange={(event) => setNextTime(event.target.value)} className={field} />
              </div>
              <div className="col-span-2">
                <label htmlFor={`${id}-count`} className="block text-sm text-gray-700">Nombre de séances, une par semaine</label>
                <input id={`${id}-count`} data-testid="close-next-count" type="number" inputMode="numeric" required min={1} max={MAX_SERIES_SESSIONS} step={1} value={nextCount} onChange={(event) => setNextCount(event.target.value)} className={field} />
              </div>
              <p className="col-span-2 text-xs text-gray-600">{t('Même patient, même type de séance et même lieu.')}</p>
            </div>}
          </fieldset>
        </div>

        <div className="border-t border-gray-200 px-5 py-4">
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
          <button type="submit" data-testid="close-session-submit" disabled={pending || nothingToAdd} className="min-h-11 w-full rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
            {pending ? 'Enregistrement…' : alreadyPresent ? 'Enregistrer' : 'Terminer la séance'}
          </button>
        </div>
      </form>
    </ModalOverlay>
  );
}
