'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { closeSessionPackageAction, createSessionPackageAction } from '@/app/actions/session-package.actions';
import { askConfirm } from '@/components/ui/ConfirmDialog';
import { useCareVocabulary } from '@/hooks/useCareVocabulary';
import { MANUAL_PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type ManualPaymentMethod } from '@/lib/growth/payment';
import { remainingLabel, type SessionPackageDTO } from '@/lib/packages/types';

const field = 'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none';

/** Forfaits et carnets du patient : vente, solde et clôture. */
export default function SessionPackagesSection({ patientId, packages, canManage }: { patientId: string; packages: SessionPackageDTO[]; canManage: boolean }) {
  const t = useCareVocabulary();
  const id = useId();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [bill, setBill] = useState(true);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const number = (name: string) => Number(String(data.get(name) ?? '').replace(/\s/g, '').replace(',', '.'));
    const paidWith: ManualPaymentMethod | null = MANUAL_PAYMENT_METHODS.find((method) => method === data.get('paidWith')) ?? null;
    setError('');
    startTransition(async () => {
      const result = await createSessionPackageAction({
        patientId, label: String(data.get('label') ?? ''), total: number('total'), alreadyUsed: number('alreadyUsed'),
        invoice: bill ? { amount: number('amount'), vatRate: number('vatRate'), paidWith } : null,
      }).catch(() => ({ ok: false as const, error: 'Connexion interrompue. Actualisez la page avant de recommencer.' }));
      if (!result.ok) { setError(result.error); return; }
      setAdding(false);
      router.refresh();
    });
  }

  async function close(item: SessionPackageDTO) {
    const warning = item.remaining > 0 ? `Il reste ${item.remaining} séance${item.remaining > 1 ? 's' : ''}, qui ne pourront plus être décomptées.` : 'L’historique est conservé.';
    if (!await askConfirm(warning, { title: `Clôturer «\u00a0${item.label}\u00a0» ?`, confirmLabel: 'Clôturer' })) return;
    setError('');
    startTransition(async () => {
      const result = await closeSessionPackageAction(item.id).catch(() => ({ ok: false as const, error: 'Connexion interrompue. Actualisez la page.' }));
      if (!result.ok) setError(result.error);
      router.refresh();
    });
  }

  return (
    <section id="forfaits" data-testid="session-packages" className="scroll-mt-24 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-gray-900">Forfaits de séances</h2>
        {canManage && !adding && <button type="button" onClick={() => { setAdding(true); setError(''); }} className="min-h-11 rounded-md border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:bg-gray-50">Ajouter un forfait</button>}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

      {adding && <form onSubmit={submit} className="mt-4 grid grid-cols-2 gap-3 border-y border-gray-200 py-4">
        <div className="col-span-2">
          <label htmlFor={`${id}-label`} className="block text-sm text-gray-700">Nom</label>
          <input id={`${id}-label`} name="label" required maxLength={120} defaultValue="Forfait 10 séances" className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-total`} className="block text-sm text-gray-700">Nombre de séances</label>
          <input id={`${id}-total`} name="total" type="number" inputMode="numeric" required min={1} max={200} defaultValue={10} className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-used`} className="block text-sm text-gray-700">Déjà faites</label>
          <input id={`${id}-used`} name="alreadyUsed" type="number" inputMode="numeric" required min={0} max={199} defaultValue={0} className={field} />
        </div>
        <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm font-medium text-gray-900">
          <input type="checkbox" checked={bill} onChange={(event) => setBill(event.target.checked)} className="h-5 w-5 rounded" />
          Créer la facture du forfait
        </label>
        {bill && <>
          <div>
            <label htmlFor={`${id}-amount`} className="block text-sm text-gray-700">Prix hors TVA (€)</label>
            <input id={`${id}-amount`} name="amount" required inputMode="decimal" pattern="[0-9 ]+([.,][0-9]{1,2})?" title="Exemple : 400 ou 399,90" className={field} />
          </div>
          <div>
            <label htmlFor={`${id}-vat`} className="block text-sm text-gray-700">TVA</label>
            <select id={`${id}-vat`} name="vatRate" defaultValue="0" className={field}>
              <option value="0">Sans TVA</option><option value="5.5">5,5 %</option><option value="10">10 %</option><option value="20">20 %</option>
            </select>
          </div>
          <div className="col-span-2">
            <label htmlFor={`${id}-paid`} className="block text-sm text-gray-700">Règlement</label>
            <select id={`${id}-paid`} name="paidWith" defaultValue="" className={field}>
              <option value="">Pas encore réglé</option>
              {MANUAL_PAYMENT_METHODS.map((method) => <option key={method} value={method}>Réglé : {PAYMENT_METHOD_LABELS[method].toLowerCase()}</option>)}
            </select>
          </div>
        </>}
        <div className="col-span-2 flex gap-2">
          <button type="button" onClick={() => setAdding(false)} disabled={pending} className="min-h-11 flex-1 rounded-md border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:bg-gray-50">Annuler</button>
          <button type="submit" disabled={pending} className="min-h-11 flex-1 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{pending ? 'Enregistrement…' : 'Enregistrer le forfait'}</button>
        </div>
      </form>}

      {packages.length === 0 && !adding && <p className="mt-3 text-sm text-gray-600">{t('Aucun forfait. Vendez plusieurs séances d’avance : chacune sera décomptée quand vous la terminez.')}</p>}
      {packages.length > 0 && <ul className="mt-3 divide-y divide-gray-200">
        {packages.map((item) => <li key={item.id} data-testid="session-package" className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-0 flex-1 basis-52">
            <p className="font-medium text-gray-900">{item.label}</p>
            <p className="text-sm text-gray-600">
              {item.active ? remainingLabel(item.remaining, item.total) : `clôturé, ${item.used} faites sur ${item.total}`}
              {item.invoice && <>, <Link href={`/facturation/factures/${item.invoice.id}`} className="underline underline-offset-2">facture {item.invoice.number}</Link> {item.invoice.paid ? 'réglée' : 'à encaisser'}</>}
            </p>
            <div role="progressbar" aria-valuemin={0} aria-valuemax={item.total} aria-valuenow={item.used} aria-label="Séances faites" className="mt-2 h-2 w-full max-w-xs overflow-hidden rounded-full bg-gray-200">
              <div className="h-full bg-indigo-600" style={{ width: `${Math.min(100, (item.used / item.total) * 100)}%` }} />
            </div>
          </div>
          {item.active && canManage && <button type="button" disabled={pending} onClick={() => void close(item)} className="min-h-11 rounded-md px-3 text-sm font-medium text-gray-700 hover:bg-gray-100">Clôturer</button>}
        </li>)}
      </ul>}
    </section>
  );
}
