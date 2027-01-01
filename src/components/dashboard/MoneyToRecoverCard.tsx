import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { MoneyToRecover, RecoverGroup } from '@/lib/services/money-to-recover.service';

const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

function Group({ testId, title, hint, group, itemHref, all }: {
  testId: string;
  title: string;
  hint: string;
  group: RecoverGroup;
  itemHref: (id: string) => string;
  all: { href: string; label: string };
}) {
  return (
    <li className="py-5 first:pt-0 last:pb-0" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-semibold text-gray-900">{title}</h3>
        <span className="shrink-0 font-semibold tabular-nums text-gray-900">{euro.format(group.amount)}</span>
      </div>
      <p className="text-sm text-gray-600">{hint}</p>
      <ul className="mt-2">
        {group.items.map((item) => (
          <li key={item.id}>
            <Link href={itemHref(item.id)} className="flex min-h-11 items-center justify-between gap-4 rounded-lg px-2 -mx-2 text-sm text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-primary-600">
              <span className="min-w-0 py-1.5">
                <span className="block truncate">{item.label}</span>
                {item.clientName && <span className="block truncate text-gray-500">{item.clientName}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">{euro.format(item.amount)}<ArrowRight className="h-4 w-4 text-gray-400" aria-hidden="true" /></span>
            </Link>
          </li>
        ))}
      </ul>
      {group.count > group.items.length && (
        <Link href={all.href} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary-700 hover:underline">{all.label}</Link>
      )}
    </li>
  );
}

/** Ce qui est gagné mais pas encore facturé ou encaissé, puis ce qui attend une relance. */
export default function MoneyToRecoverCard({ data }: { data: MoneyToRecover }) {
  const { toInvoice, overdueInvoices, silentQuotes, maintenanceOverdue } = data;
  const due = toInvoice.amount + overdueInvoices.amount;
  const empty = !toInvoice.count && !overdueInvoices.count && !silentQuotes.count && !maintenanceOverdue;

  return (
    <section aria-labelledby="money-to-recover-title" data-testid="money-to-recover" data-guide-title="Argent à récupérer" data-guide-text="Chantiers issus d’un devis et terminés sans facture finale, factures en retard, devis sans réponse et entretiens dépassés. Chaque ligne ouvre le document concerné." className="rounded-2xl border border-gray-200 bg-white p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="money-to-recover-title" className="text-lg font-bold text-gray-900">Argent à récupérer</h2>
        {due > 0 && <p className="text-2xl font-bold tabular-nums text-gray-900" data-testid="money-to-recover-total">{euro.format(due)}</p>}
      </div>
      {empty ? (
        <p className="mt-2 text-sm text-gray-600">Rien en attente : aucun chantier à facturer, aucune facture en retard, aucun devis à relancer.</p>
      ) : (
        <ul className="mt-5 divide-y divide-gray-100">
          {toInvoice.count > 0 && <Group testId="recover-to-invoice" title="Chantiers à facturer" hint={`${plural(toInvoice.count, 'chantier terminé', 'chantiers terminés')} sans facture finale`} group={toInvoice} itemHref={(id) => `/facturation/devis/${id}`} all={{ href: '/facturation/devis', label: 'Voir tous les devis' }} />}
          {overdueInvoices.count > 0 && <Group testId="recover-overdue" title="Factures en retard" hint={plural(overdueInvoices.count, 'facture échue', 'factures échues')} group={overdueInvoices} itemHref={(id) => `/facturation/factures/${id}`} all={{ href: '/facturation/tresorerie', label: 'Voir toutes les factures en retard' }} />}
          {silentQuotes.count > 0 && <Group testId="recover-quotes" title="Devis à relancer" hint={`${plural(silentQuotes.count, 'devis envoyé', 'devis envoyés')} depuis au moins 7 jours, sans réponse (non compté dans le total)`} group={silentQuotes} itemHref={(id) => `/facturation/devis/${id}`} all={{ href: '/facturation/devis', label: 'Voir tous les devis' }} />}
          {maintenanceOverdue > 0 && (
            <li className="py-5 last:pb-0 first:pt-0" data-testid="recover-maintenance">
              <h3 className="font-semibold text-gray-900">Entretiens à proposer</h3>
              <Link href="/operations/equipements" className="-mx-2 flex min-h-11 items-center justify-between gap-4 rounded-lg px-2 text-sm text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-primary-600">
                {plural(maintenanceOverdue, 'équipement a dépassé sa date d’entretien', 'équipements ont dépassé leur date d’entretien')}
                <ArrowRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
              </Link>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
