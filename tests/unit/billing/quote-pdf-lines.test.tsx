// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isValidElement, type ReactNode } from 'react';
import { InvoicePDF } from '@/components/crm/InvoicePDF';
import { QuotePDF } from '@/components/crm/QuotePDF';

type PdfProps = Parameters<typeof QuotePDF>[0];

/** Texte affiché par le document, dans l'ordre, sans générer le fichier. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('|');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

const line = (id: string, description: string, sectionId: string | null) => ({
  id, invoiceId: 'q', description, sectionId, quantity: 1, unitPrice: 10, taxRate: 20, taxAmount: 2, totalHT: 10, totalTTC: 12, discountRate: 0,
});
const quote: PdfProps['quote'] = {
  id: 'q', organizationId: 'o', clientId: 'c', type: 'quote', number: 'DEV-1', status: 'draft', date: '2026-12-30', dueDate: '2027-01-30',
  totalHT: 20, taxAmount: 4, totalTTC: 24, createdAt: '2026-12-30', updatedAt: '2026-12-30',
  sections: [{ id: 's1', organizationId: 'o', invoiceId: 'q', kind: 'lot', title: 'Plomberie', position: 0, isOptional: false, isSelected: true, createdAt: '', updatedAt: '' }],
  lines: [line('l1', 'Tuyauterie cuivre', 's1'), line('l2', 'Déplacement', null)],
};
const organization: PdfProps['organization'] = { id: 'o', name: 'Atelier Test', industry: 'Plomberie', isPublic: false, country: 'FR', createdAt: '', updatedAt: '' };
const client = { name: 'Camille Durand' };

describe('PDF remis au client : toutes les lignes facturées sont visibles', () => {
  it('devis avec lots', async () => {
    const text = textOf(await QuotePDF({ quote, organization, client }));
    expect(text).toContain('Lot : Plomberie');
    expect(text).toContain('Tuyauterie cuivre');
    expect(text).toContain('Hors lot');
    expect(text).toContain('Déplacement');
  });

  it('facture avec lots', async () => {
    const text = textOf(await InvoicePDF({ invoice: { ...quote, type: 'invoice' }, organization, client }));
    expect(text).toContain('Plomberie');
    expect(text).toContain('Tuyauterie cuivre');
    expect(text).toContain('Déplacement');
  });
});
