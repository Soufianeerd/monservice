import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ParamedicalPracticeDashboard from '@/components/dashboard/ParamedicalPracticeDashboard';
import { getParamedicalWorkspaceConfig } from '@/lib/workspaces/paramedical/config';
import { resolveWorkspace } from '@/lib/workspaces/resolver';
import type { PracticeDay } from '@/lib/practice-day/types';
import { PracticeDashboardOrganization } from '@/components/dashboard/ParamedicalPracticeDashboard';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/actions/practice-day.actions', () => ({ closeSessionAction: vi.fn() }));
vi.mock('@/app/actions/scheduling.actions', () => ({ markAppointmentNoShowAction: vi.fn() }));

const emptyDay: PracticeDay = { isPractitioner: true, today: [], toClose: [], notesToWrite: [], unpaid: { count: 0, total: 0, oldest: [] }, toCallBack: [], prices: {} };

describe('ParamedicalPracticeDashboard', () => {
  const mockOrganization = {
    name: 'Mon Cabinet Test',
    address: '12 rue de la Paix',
    city: 'Paris',
    postalCode: '75000',
    phone: '0102030405'
  } satisfies PracticeDashboardOrganization;

  const emptyData = {
    openTaskCount: 0,
    nextTasks: []
  };

  const tasksData = {
    openTaskCount: 2,
    nextTasks: [
      { id: '1', title: 'Faire bilan', dueDate: '2026-10-01', status: 'pending', priority: 'high' },
      { id: '2', title: 'Rappeler M. Dupont', dueDate: null, status: 'in_progress', priority: 'medium' }
    ]
  };

  it('renders base elements correctly', () => {
    render(
      <ParamedicalPracticeDashboard 
        workspace={getParamedicalWorkspaceConfig('physiotherapist')} 
        organization={mockOrganization} 
        data={tasksData} 
        day={emptyDay} 
      />
    );
    
    // Titre "Aujourd'hui"
    expect(screen.getByText("Aujourd'hui")).toBeInTheDocument();
    
    // Label humain
    expect(screen.getByText('Masseur-Kinésithérapeute')).toBeInTheDocument();
    
    expect(screen.getByRole('link', { name: /Ajouter un patient/i })).toHaveAttribute('href', '/patients/new');
    expect(screen.getByRole('link', { name: /Planifier un rendez-vous/i })).toHaveAttribute('href', '/agenda/calendrier');
    expect(screen.getByRole('link', { name: /Créer une facture/i })).toHaveAttribute('href', '/facturation/factures/new');
    expect(screen.getByRole('link', { name: /Configurer les lieux et l’équipe/i })).toHaveAttribute('href', '/parametres/cabinet');

    // Tours
    const overview = document.querySelector('[data-tour="dashboard-overview"]');
    expect(overview).toBeInTheDocument();
    const activities = document.querySelector('[data-tour="dashboard-activities"]');
    expect(activities).toBeInTheDocument();
  });

  it('renders health base correctly without profession', () => {
    const workspace = resolveWorkspace({ sector: 'health', profession: null });
    if (workspace.type !== 'paramedical') throw new Error('Expected paramedical workspace');
    
    render(
      <ParamedicalPracticeDashboard 
        workspace={workspace} 
        organization={mockOrganization} 
        data={emptyData} 
        day={emptyDay} 
      />
    );
    expect(screen.getByText('Espace Paramédical')).toBeInTheDocument();
  });

  it('displays tasks when present', () => {
    render(
      <ParamedicalPracticeDashboard 
        workspace={getParamedicalWorkspaceConfig('physiotherapist')} 
        organization={mockOrganization} 
        data={tasksData} 
        day={emptyDay} 
      />
    );
    expect(screen.getByText('Faire bilan')).toBeInTheDocument();
    expect(screen.getByText('Rappeler M. Dupont')).toBeInTheDocument();
    // 2 tasks
    expect(screen.getByText('2 tâches ouvertes')).toBeInTheDocument();
  });

  it('displays empty state correctly', () => {
    render(
      <ParamedicalPracticeDashboard 
        workspace={getParamedicalWorkspaceConfig('physiotherapist')} 
        organization={mockOrganization} 
        data={emptyData} 
        day={emptyDay} 
      />
    );
    expect(screen.getByText('Aucune tâche ouverte.')).toBeInTheDocument();
    expect(screen.getByText('Voir les tâches')).toBeInTheDocument();
  });

  it('does not display unwanted strings', () => {
    render(
      <ParamedicalPracticeDashboard 
        workspace={getParamedicalWorkspaceConfig('physiotherapist')} 
        organization={mockOrganization} 
        data={tasksData} 
        day={emptyDay} 
      />
    );
    
    expect(screen.queryByText('Clients')).not.toBeInTheDocument();
    expect(screen.queryByText('Deals')).not.toBeInTheDocument();
    expect(screen.queryByText('Rendez-vous')).not.toBeInTheDocument();
    expect(screen.queryByText('Séances aujourd’hui')).not.toBeInTheDocument();
  });

  it('renders dietitian dashboard correctly with specialized label and customerPlural terminology', () => {
    const dietitianWs = getParamedicalWorkspaceConfig('dietitian');
    render(
      <ParamedicalPracticeDashboard 
        workspace={dietitianWs} 
        organization={mockOrganization} 
        data={emptyData} 
        day={emptyDay} 
      />
    );
    
    expect(screen.getByText('Diététicien')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ajouter un patient/i })).toBeInTheDocument();
  });
});
