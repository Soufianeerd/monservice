import 'server-only';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db/server';
import { OPEN_INVOICE_STATUSES } from '@/lib/growth/payment';

// « Argent à récupérer » : ce qu'un artisan a gagné sans l'avoir encore facturé
// ou encaissé, et ce qui attend une relance. Lecture seule, organisation courante.
//
// Un chantier n'est « à facturer » que s'il vient d'un devis : c'est le seul lien
// enregistré entre une intervention et sa facture. Une intervention créée sans
// devis n'est pas comptée, car sa facture éventuelle ne lui est pas rattachée.

/** Un devis envoyé est « sans réponse » au bout de ce nombre de jours. */
export const QUOTE_SILENCE_DAYS = 7;
const MAX_ITEMS = 3;

export type RecoverItem = { id: string; label: string; clientName: string | null; amount: number };
export type RecoverGroup = { count: number; amount: number; items: RecoverItem[] };
export type MoneyToRecover = {
  toInvoice: RecoverGroup;
  overdueInvoices: RecoverGroup;
  silentQuotes: RecoverGroup;
  maintenanceOverdue: number;
};

function toGroup(rows: Iterable<Record<string, unknown>>): RecoverGroup {
  const list = [...rows];
  return {
    count: Number(list[0]?.total_count ?? 0),
    amount: Number(list[0]?.total_amount ?? 0),
    items: list.map((row) => ({
      id: String(row.id),
      label: String(row.label),
      clientName: typeof row.client_name === 'string' ? row.client_name : null,
      amount: Number(row.amount),
    })),
  };
}

export async function getMoneyToRecover(organizationId: string, now: Date = new Date()): Promise<MoneyToRecover> {
  const today = now.toISOString().slice(0, 10);
  const silentSince = new Date(now.getTime() - QUOTE_SILENCE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const openStatuses = sql.join(OPEN_INVOICE_STATUSES.map((status) => sql`${status}`), sql`, `);

  const [toInvoice, overdueInvoices, silentQuotes, maintenance] = await Promise.all([
    // Un chantier par devis ; les acomptes déjà facturés sont déduits.
    db.execute(sql`
      select due.id, due.label, c.name as client_name, due.amount,
             count(*) over () as total_count, sum(due.amount) over () as total_amount
      from (
        select q.id, min(w.title) as label, q.client_id, min(w.actual_end) as finished_at,
               greatest(0, q.total_ttc - coalesce((
                 select sum(d.total_ttc) from invoices d
                 where d.organization_id = q.organization_id and d.source_quote_id = q.id
                   and d.type = 'invoice' and d.invoice_subtype = 'deposit' and d.status not in ('cancelled', 'superseded')
               ), 0)) as amount
        from invoices q
        join field_service_work_orders w on w.source_quote_id = q.id and w.organization_id = q.organization_id
        where q.organization_id = ${organizationId} and q.type = 'quote' and w.status = 'completed'
          and not exists (
            select 1 from invoices f
            where f.organization_id = q.organization_id and f.source_quote_id = q.id
              and f.type = 'invoice' and f.invoice_subtype <> 'deposit' and f.status not in ('cancelled', 'superseded')
          )
        group by q.id
      ) due
      left join clients c on c.id = due.client_id and c.organization_id = ${organizationId}
      where due.amount > 0
      order by due.finished_at nulls last, due.id limit ${MAX_ITEMS}`),
    db.execute(sql`
      select late.id, late.number as label, c.name as client_name, late.amount,
             count(*) over () as total_count, sum(late.amount) over () as total_amount
      from (
        select i.id, i.number, i.client_id, i.due_date,
               case when i.amount_due > 0 then i.amount_due else greatest(0, i.total_ttc - i.prepaid_amount) end as amount
        from invoices i
        where i.organization_id = ${organizationId} and i.type = 'invoice' and i.status in (${openStatuses})
          and i.due_date <> '' and left(i.due_date, 10) < ${today}
      ) late
      left join clients c on c.id = late.client_id and c.organization_id = ${organizationId}
      where late.amount > 0
      order by late.due_date, late.id limit ${MAX_ITEMS}`),
    db.execute(sql`
      select q.id, q.number as label, c.name as client_name, q.total_ttc as amount,
             count(*) over () as total_count, sum(q.total_ttc) over () as total_amount
      from invoices q
      left join clients c on c.id = q.client_id and c.organization_id = q.organization_id
      where q.organization_id = ${organizationId} and q.type = 'quote' and q.status in ('sent', 'viewed')
        and left(q.date, 10) <= ${silentSince}
      order by q.date, q.id limit ${MAX_ITEMS}`),
    db.execute(sql`
      select count(*) as total_count from field_service_assets
      where organization_id = ${organizationId} and status <> 'decommissioned' and next_maintenance_on < ${today}::date`),
  ]);

  return {
    toInvoice: toGroup(toInvoice),
    overdueInvoices: toGroup(overdueInvoices),
    silentQuotes: toGroup(silentQuotes),
    maintenanceOverdue: Number(maintenance[0]?.total_count ?? 0),
  };
}
