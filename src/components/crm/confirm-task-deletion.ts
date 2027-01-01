import { askConfirm } from '@/components/ui/ConfirmDialog';

/** Confirmation de suppression ; pour une série, demande aussi le sort des suivants. */
export async function confirmTaskDeletion(task: { seriesId?: string | null }): Promise<{ following: boolean } | null> {
  if (!await askConfirm('Êtes-vous sûr de vouloir supprimer cette tâche ?')) return null;
  if (!task.seriesId) return { following: false };
  return {
    following: await askConfirm('Ce rendez-vous se répète. Supprimer aussi les suivants ?', {
      title: 'Rendez-vous répété', confirmLabel: 'Supprimer aussi les suivants', cancelLabel: 'Seulement celui-ci',
    }),
  };
}
