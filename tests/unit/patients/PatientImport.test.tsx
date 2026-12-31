import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PatientImport from '@/components/patients/PatientImport';

const importPatientsAction = vi.fn();
vi.mock('@/app/actions/patient-registry.actions', () => ({ importPatientsAction: (rows: unknown) => importPatientsAction(rows) }));

const paste = (text: string) => {
  fireEvent.change(screen.getByLabelText('Ou par copier-coller'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
};

describe('écran d’import', () => {
  beforeEach(() => importPatientsAction.mockReset());

  it('lit un fichier Excel et annonce ce qui sera importé', async () => {
    render(<PatientImport />);
    const file = new File([readFileSync('tests/fixtures/patients.xlsx')], 'patients.xlsx');
    fireEvent.change(screen.getByTestId('import-file'), { target: { files: [file] } });
    expect((await screen.findByTestId('import-summary')).textContent).toBe('2 patients à importer, 1 ligne à corriger');
    expect(screen.getByText('Ligne 5 : Date de naissance manquante')).toBeTruthy();
    expect(screen.getByText('Exemple : 14/02/1985')).toBeTruthy();
    expect(screen.getByText('Exemple : 0612345678')).toBeTruthy();
    expect(importPatientsAction).not.toHaveBeenCalled();
  });

  it('demande la colonne manquante, puis importe et nomme les doublons', async () => {
    importPatientsAction.mockResolvedValue({ ok: true, created: 1, duplicates: [1] });
    render(<PatientImport />);
    paste('Nom\tPrénom\tAnniv\nDurand\tClaire\t14/02/1985\nPetit\tPaul\t01/01/1990');
    expect(screen.getByText('Choisissez la colonne : Date de naissance.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Date de naissance *'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('import-submit'));
    const outcome = await screen.findByTestId('import-outcome');
    expect(outcome.textContent).toContain('1 patient ajouté');
    expect(outcome.textContent).toContain('Ligne 3 : Déjà dans votre liste');
  });

  it('envoie par lots et dit clairement où l’import s’est arrêté', async () => {
    importPatientsAction.mockResolvedValueOnce({ ok: true, created: 200, duplicates: [] }).mockResolvedValueOnce({ ok: false, error: 'L’enregistrement a échoué.' });
    render(<PatientImport />);
    paste(['Nom;Prénom;Date de naissance', ...Array.from({ length: 450 }, (_, index) => `Nom${index};Lea;01/01/1990`)].join('\n'));
    fireEvent.click(screen.getByTestId('import-submit'));
    await waitFor(() => expect(screen.getByTestId('import-outcome').textContent).toContain('200 patients ajoutés'));
    expect(importPatientsAction).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('import-outcome').textContent).toContain('ne seront pas créées deux fois');
  });
});
