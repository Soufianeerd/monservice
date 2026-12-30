import { adaptCareText, vocabularyFromCustomerTerm } from '@/lib/workspaces/paramedical/vocabulary';
import Link from 'next/link';
import { Calendar, CheckSquare, FileText, Settings, MapPin, Briefcase, AlertCircle, Clock, Users } from 'lucide-react';
import { ParamedicalWorkspaceConfig } from '@/lib/workspaces/types';
import { PracticeDashboardData } from '@/lib/services/practice-dashboard.service';
import { Organization } from '@/lib/data/interfaces';
import type { PracticeDay } from '@/lib/practice-day/types';
import PracticeDayBoard from './PracticeDayBoard';

export type PracticeDashboardOrganization = Readonly<
  Pick<Organization, 'name' | 'address' | 'city' | 'postalCode' | 'phone'>
>;

interface ParamedicalPracticeDashboardProps {
  workspace: ParamedicalWorkspaceConfig;
  organization: PracticeDashboardOrganization;
  data: PracticeDashboardData;
  day: PracticeDay;
}

export default function ParamedicalPracticeDashboard({
  workspace,
  organization,
  data,
  day,
}: ParamedicalPracticeDashboardProps) {
  const vocabulary = vocabularyFromCustomerTerm(workspace.terminology.customerSingular);
  const t = (text: string) => adaptCareText(text, vocabulary);
  const professionLabel = workspace.label;
  
  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'Aucune échéance';
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  const formatMoney = (value: number) => value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

  const getPriorityColor = (priority: string | null) => {
    switch (priority) {
      case 'high':
        return 'text-red-600 bg-red-50 border-red-100';
      case 'medium':
        return 'text-orange-600 bg-orange-50 border-orange-100';
      case 'low':
        return 'text-green-600 bg-green-50 border-green-100';
      default:
        return 'text-gray-600 bg-gray-50 border-gray-100';
    }
  };

  const getPriorityLabel = (priority: string | null) => {
    switch (priority) {
      case 'high': return 'Haute';
      case 'medium': return 'Moyenne';
      case 'low': return 'Basse';
      default: return 'Normale';
    }
  };

  const locationText = [organization.address, organization.postalCode, organization.city]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-8">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-gray-200 pb-6" data-tour="dashboard-overview">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Aujourd'hui</h1>
          <div className="flex items-center gap-4 text-gray-500">
            <span className="flex items-center gap-1.5 font-medium text-gray-700">
              <Briefcase className="w-4 h-4" />
              {organization.name}
            </span>
            <span className="text-gray-300">&bull;</span>
            <span className="font-medium text-gray-600">{professionLabel}</span>
          </div>
        </div>
        
        {locationText ? (
          <div className="flex items-center gap-1.5 text-sm text-gray-500 bg-gray-50 px-3 py-1.5 rounded-md border border-gray-100">
            <MapPin className="w-4 h-4 text-gray-400" />
            {locationText}
          </div>
        ) : (
          <Link 
            href="/parametres/organisation"
            className="text-sm text-blue-600 hover:text-blue-700 hover:underline flex items-center gap-1"
          >
            {t('Compléter les coordonnées du cabinet')}
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8" data-tour="dashboard-activities">
        <div className="lg:col-span-2 space-y-6">
          <PracticeDayBoard day={day} />
          <div data-guide="dashboard-tasks" data-guide-title="Vos tâches" data-guide-text="Ce cadre affiche les rappels administratifs ouverts, leurs échéances et leur priorité. Utilisez Voir les tâches pour les retrouver ou en ajouter. Une tâche ne réserve pas de rendez-vous." className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                Vos tâches
                <span className="bg-blue-100 text-blue-700 text-xs font-medium px-2.5 py-0.5 rounded-full">
                  {data.openTaskCount} {data.openTaskCount > 1 ? 'tâches ouvertes' : 'tâche ouverte'}
                </span>
              </h2>
            </div>
            
            <div className="divide-y divide-gray-100">
              {data.nextTasks.length > 0 ? (
                data.nextTasks.map((task) => (
                  <div key={task.id} className="p-6 hover:bg-gray-50 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <h3 className="font-medium text-gray-900">{task.title}</h3>
                        <div className="flex items-center gap-4 text-sm text-gray-500">
                          <span className="flex items-center gap-1">
                            <Clock className="w-4 h-4" />
                            {formatDate(task.dueDate)}
                          </span>
                        </div>
                      </div>
                      <span className={`text-xs font-medium px-2.5 py-1 rounded-md border ${getPriorityColor(task.priority)}`}>
                        {getPriorityLabel(task.priority)}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-12 text-center">
                  <div className="w-12 h-12 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                    <CheckSquare className="w-6 h-6 text-gray-400" />
                  </div>
                  <h3 className="text-sm font-medium text-gray-900 mb-1">Aucune tâche ouverte.</h3>
                  <p className="text-sm text-gray-500 mb-4">Vous êtes à jour dans vos tâches !</p>
                  <Link 
                    href="/agenda/taches"
                    className="text-sm font-medium text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-4 py-2 rounded-md transition-colors"
                  >
                    Voir les tâches
                  </Link>
                </div>
              )}
            </div>
            
            {data.openTaskCount > data.nextTasks.length && (
              <div className="bg-gray-50 px-6 py-4 border-t border-gray-100 text-center">
                <Link 
                  href="/agenda/taches"
                  className="text-sm font-medium text-blue-600 hover:text-blue-700 hover:underline"
                >
                  Voir les {data.openTaskCount - data.nextTasks.length} autres tâches
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Sidebar / Quick Links */}
        <div className="space-y-6">
          {(day.notesToWrite.length > 0 || day.unpaid.count > 0 || day.toCallBack.length > 0 || day.toRenew.length > 0) && <div data-testid="practice-follow-up" className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white px-5 shadow-sm">
            {day.notesToWrite.length > 0 && <section className="py-4">
              <h2 className="font-semibold text-gray-900">Notes à écrire</h2>
              <ul className="mt-1">{day.notesToWrite.map((note) => <li key={`${note.patientId}-${note.date}`}>
                <Link href={`/patients/${note.patientId}/clinique`} className="flex min-h-11 items-center justify-between gap-3 text-sm text-gray-800 hover:underline"><span>{note.patientName}</span><span className="shrink-0 text-gray-600">{formatDate(note.date)}{note.draft ? ', commencée' : ''}</span></Link>
              </li>)}</ul>
            </section>}
            {day.unpaid.count > 0 && <section className="py-4">
              <h2 className="font-semibold text-gray-900">À encaisser : {formatMoney(day.unpaid.total)}</h2>
              <ul className="mt-1">{day.unpaid.oldest.map((invoice) => <li key={invoice.id}>
                <Link href={`/facturation/factures/${invoice.id}`} className="flex min-h-11 items-center justify-between gap-3 text-sm text-gray-800 hover:underline"><span>{invoice.name}</span><span className={`shrink-0 text-right ${invoice.late ? 'text-red-700' : 'text-gray-600'}`}>{formatMoney(invoice.amount)}{invoice.late ? ', en retard' : ''}</span></Link>
              </li>)}</ul>
              {day.unpaid.count > day.unpaid.oldest.length && <Link href="/facturation/tresorerie" className="inline-flex min-h-11 items-center text-sm font-medium text-indigo-700 hover:underline">Voir les {day.unpaid.count} factures</Link>}
            </section>}
            {day.toRenew.length > 0 && <section className="py-4">
              <h2 className="font-semibold text-gray-900">Forfaits à renouveler</h2>
              <ul className="mt-1">{day.toRenew.slice(0, 5).map((item) => <li key={item.packageId}>
                <Link href={`/patients/${item.patientId}#forfaits`} className="flex min-h-11 items-center justify-between gap-3 text-sm text-gray-800 hover:underline"><span>{item.patientName}</span><span className="shrink-0 text-gray-600">{item.remaining === 0 ? 'terminé' : 'dernière séance'}</span></Link>
              </li>)}</ul>
            </section>}
            {day.toCallBack.length > 0 && <section className="py-4">
              <h2 className="font-semibold text-gray-900">À rappeler</h2>
              <p className="text-sm text-gray-600">Absents sans nouveau rendez-vous.</p>
              <ul className="mt-1">{day.toCallBack.map((patient) => <li key={patient.patientId} className="flex min-h-11 items-center justify-between gap-3 text-sm">
                <Link href={`/patients/${patient.patientId}`} className="text-gray-800 hover:underline">{patient.patientName}</Link>
                {patient.phone ? <a href={`tel:${patient.phone.replace(/[^+\d]/g, '')}`} className="inline-flex min-h-11 shrink-0 items-center font-medium text-indigo-700 hover:underline">{patient.phone}</a> : <span className="shrink-0 text-gray-600">Sans téléphone</span>}
              </li>)}</ul>
            </section>}
          </div>}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">
              Commencer une action
            </h2>
            <nav className="space-y-3" aria-label="Actions du cabinet">
              {[
                { href: '/patients/new', label: t('Ajouter un patient'), description: 'Créer sa fiche administrative.', icon: Users },
                { href: '/agenda/calendrier', label: 'Planifier un rendez-vous', description: t('Choisir un patient, une date et un praticien.'), icon: Calendar },
                { href: '/facturation/factures/new', label: 'Créer une facture', description: t('Choisir le patient et ses prestations.'), icon: FileText },
              ].map(action => <Link key={action.href} data-guide={action.href === '/facturation/factures/new' ? 'dashboard-patient-invoice' : undefined} href={action.href} className="flex items-start gap-3 rounded-lg border border-gray-200 p-3 text-gray-700 hover:bg-gray-50"><action.icon className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" /><span><span className="block font-medium">{action.label}</span><span className="mt-1 block text-xs text-gray-500">{action.description}</span></span></Link>)}
            </nav>
            <div className="mt-5 border-t border-gray-200 pt-4 text-sm text-gray-600"><p className="mb-2 font-medium text-gray-900">Préparer votre agenda</p><p className="text-xs">Ajoutez vos lieux et praticiens, puis définissez vos horaires et types de séances.</p><Link href="/parametres/cabinet" className="mt-3 inline-block font-medium text-indigo-600">Configurer les lieux et l’équipe →</Link></div>
          </div>
        </div>
      </div>
    </div>
  );
}
