'use client';

import { useCareVocabulary } from '@/hooks/useCareVocabulary';
import { announceGuideSaved } from '@/components/onboarding/definitions/workflows';

import React, { useState, useEffect, useTransition } from 'react';
import {
  SchedulingBootstrapDTO,
  SchedulingPatientOptionDTO,
} from '@/lib/scheduling/types';
import {
  saveAppointmentAction,
  searchPatientsAction,
} from '@/app/actions/scheduling.actions';
import { getCurrentLocalDateInTimezone } from '@/lib/scheduling/availability';
import { describeSkipped, formatSessionDate, MAX_SERIES_SESSIONS, seriesDates, type SkippedSession } from '@/lib/scheduling/series';

interface Props {
  bootstrap: SchedulingBootstrapDTO;
  initialData?: {
    appointmentId?: string;
    patientId?: string;
    patientName?: string;
    practitionerId?: string;
    appointmentTypeId?: string;
    locationId?: string;
    roomId?: string | null;
    localDate?: string;
    localStartTime?: string;
  };
  onSuccess: () => void;
  onCancel: () => void;
}

export function AppointmentForm({
  bootstrap,
  initialData,
  onSuccess,
  onCancel,
}: Props) {
  const t = useCareVocabulary();
  const isReschedule = Boolean(initialData?.appointmentId);

  // Form Fields
  const [patientId, setPatientId] = useState(initialData?.patientId || '');
  const [selectedPatientDisplay, setSelectedPatientDisplay] = useState(
    initialData?.patientName || ''
  );
  const [practitionerId, setPractitionerId] = useState(
    initialData?.practitionerId || bootstrap.practitioners[0]?.id || ''
  );
  const [locationId, setLocationId] = useState(
    initialData?.locationId || bootstrap.locations[0]?.id || ''
  );
  const [roomId, setRoomId] = useState(initialData?.roomId || '');
  const [appointmentTypeId, setAppointmentTypeId] = useState(
    initialData?.appointmentTypeId || bootstrap.appointmentTypes[0]?.id || ''
  );

  const initialLocation = bootstrap.locations.find(
    (l) => l.id === (initialData?.locationId || bootstrap.locations[0]?.id)
  );
  const initialTimezone = initialLocation?.timezone || 'Europe/Paris';

  const [localDate, setLocalDate] = useState(
    initialData?.localDate || getCurrentLocalDateInTimezone(new Date(), initialTimezone)
  );
  const [localStartTime, setLocalStartTime] = useState(
    initialData?.localStartTime || '09:00'
  );

  // Patient Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SchedulingPatientOptionDTO[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Répétition : 0 = une seule séance.
  const [everyWeeks, setEveryWeeks] = useState(0);
  const [sessionCount, setSessionCount] = useState('10');
  const [report, setReport] = useState<{ createdCount: number; skipped: SkippedSession[] } | null>(null);
  const plannedCount = Number(sessionCount);
  const lastDate = everyWeeks > 0 && localDate && Number.isInteger(plannedCount) && plannedCount >= 2 && plannedCount <= MAX_SERIES_SESSIONS
    ? seriesDates(localDate, { everyWeeks, count: plannedCount }).at(-1) ?? null
    : null;

  // Submission State
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Selected entities
  const selectedLocation = bootstrap.locations.find((l) => l.id === locationId);
  const selectedType = bootstrap.appointmentTypes.find((t) => t.id === appointmentTypeId);
  const availableRooms = bootstrap.rooms.filter((r) => r.locationId === locationId);

  // Filter practitioners assigned to this location
  const availablePractitioners = bootstrap.practitioners.filter((p) =>
    locationId ? p.assignedLocationIds.includes(locationId) : true
  );

  // Handle patient search debounce
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        const results = await searchPatientsAction(searchQuery.trim(), 10);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSelectPatient = (patient: SchedulingPatientOptionDTO) => {
    setPatientId(patient.id);
    setSelectedPatientDisplay(`${patient.displayName} (Né(e) le ${patient.birthDate})`);
    setSearchQuery('');
    setSearchResults([]);
  };

  const calculateEndTime = () => {
    if (!selectedType || !localStartTime) return '';
    const [h, m] = localStartTime.split(':').map(Number);
    if (h === undefined || m === undefined) return '';
    const totalMinutes = h * 60 + m + selectedType.durationMinutes;
    const endH = Math.floor(totalMinutes / 60) % 24;
    const endM = totalMinutes % 60;
    return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!patientId) {
      setErrorMessage(t('Veuillez sélectionner un patient'));
      return;
    }

    startTransition(async () => {
      try {
        const appointment = { patientId, practitionerId, appointmentTypeId, locationId, roomId: roomId || null, localDate, localStartTime };
        const result = isReschedule && initialData?.appointmentId
          ? await saveAppointmentAction({ ...appointment, appointmentId: initialData.appointmentId })
          : await saveAppointmentAction(appointment, everyWeeks > 0 ? { everyWeeks, count: plannedCount } : null);
        if (!result.ok) {
          setErrorMessage(result.error);
          return;
        }
        announceGuideSaved(result.createdCount > 1 ? 'Les rendez-vous sont enregistrés.' : 'Le rendez-vous est enregistré.');
        if (result.skipped.length > 0) setReport(result);
        else onSuccess();
      } catch {
        setErrorMessage('Connexion interrompue. Vérifiez l’agenda avant de recommencer.');
      }
    });
  };

  if (report) {
    return (
      <div data-testid="series-report" className="w-full max-w-xl rounded-2xl border border-gray-100 bg-white p-6 shadow-xl">
        <h3 className="text-xl font-bold text-gray-900">{report.createdCount} rendez-vous {report.createdCount > 1 ? 'enregistrés' : 'enregistré'}</h3>
        <p className="mt-3 text-sm text-gray-700">{report.skipped.length > 1 ? 'Ces dates n’ont pas été réservées, à placer à la main :' : 'Cette date n’a pas été réservée, à placer à la main :'}</p>
        <ul className="mt-2 max-h-64 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-gray-900">
          {describeSkipped(report.skipped).map((line) => <li key={line}>{line}</li>)}
        </ul>
        <button type="button" onClick={onSuccess} className="mt-6 min-h-11 w-full rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">Voir l’agenda</button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-gray-100">
      <h3 className="text-xl font-bold text-gray-900 mb-2">
        {isReschedule ? 'Replanifier la séance' : 'Planifier une nouvelle séance'}
      </h3>
      <p className="text-xs text-gray-500 mb-6">
        Fuseau horaire de planification : <span className="font-semibold text-gray-700">{selectedLocation?.timezone || 'Europe/Paris'}</span>
      </p>

      {errorMessage && (
        <div role="alert" className="mb-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {errorMessage}
        </div>
      )}

      <form data-guide-form="rendez-vous" onSubmit={handleSubmit} className="space-y-4">
        {/* PATIENT SEARCH */}
        <div>
          <label className="block text-sm font-medium text-gray-700">{t("Patient *")}</label>
          {selectedPatientDisplay ? (
            <div className="mt-1 flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <span className="text-sm font-semibold text-blue-900">{selectedPatientDisplay}</span>
              {!isReschedule && (
                <button
                  type="button"
                  onClick={() => {
                    setPatientId('');
                    setSelectedPatientDisplay('');
                  }}
                  className="text-xs text-blue-600 hover:text-blue-800 underline"
                >
                  Changer
                </button>
              )}
            </div>
          ) : (
            <div className="relative mt-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par nom ou prénom..."
                className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
              />
              {isSearching && (
                <div className="absolute right-3 top-2.5 text-xs text-gray-400">Recherche...</div>
              )}
              {searchResults.length > 0 && (
                <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg">
                  {searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPatient(p)}
                      className="block w-full text-left px-4 py-2 text-sm hover:bg-blue-50 border-b border-gray-50"
                    >
                      <div className="font-semibold text-gray-900">{p.displayName}</div>
                      <div className="text-xs text-gray-500">Né(e) le {p.birthDate}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* LOCATION & PRACTITIONER */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="fld-8ca1897c" className="block text-sm font-medium text-gray-700">Lieu de consultation *</label>
            <select id="fld-8ca1897c"
              value={locationId}
              onChange={(e) => {
                setLocationId(e.target.value);
                setRoomId('');
              }}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
            >
              {bootstrap.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fld-b49c0487" className="block text-sm font-medium text-gray-700">Praticien *</label>
            <select id="fld-b49c0487"
              value={practitionerId}
              onChange={(e) => setPractitionerId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
            >
              {availablePractitioners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* TYPE & ROOM */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="fld-7a05dd4e" className="block text-sm font-medium text-gray-700">Type de séance *</label>
            <select id="fld-7a05dd4e"
              value={appointmentTypeId}
              onChange={(e) => setAppointmentTypeId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
            >
              {bootstrap.appointmentTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.durationMinutes} min)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fld-e7cde095" className="block text-sm font-medium text-gray-700">Salle (optionnel)</label>
            <select id="fld-e7cde095"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
            >
              <option value="">Aucune salle spécifique</option>
              {availableRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* DATE & TIME */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="fld-432c9e4b" className="block text-sm font-medium text-gray-700">Date locale *</label>
            <input id="fld-432c9e4b"
              type="date"
              required
              value={localDate}
              onChange={(e) => setLocalDate(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="fld-402bc457" className="block text-sm font-medium text-gray-700">Heure de début *</label>
            <input id="fld-402bc457"
              type="time"
              required
              value={localStartTime}
              onChange={(e) => setLocalStartTime(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* RÉPÉTITION */}
        {!isReschedule && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="appointment-repeat" className="block text-sm font-medium text-gray-700">Répéter</label>
              <select id="appointment-repeat" value={everyWeeks} onChange={(e) => setEveryWeeks(Number(e.target.value))}
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500">
                <option value={0}>Une seule séance</option>
                <option value={1}>Chaque semaine</option>
                <option value={2}>Toutes les 2 semaines</option>
                <option value={3}>Toutes les 3 semaines</option>
                <option value={4}>Toutes les 4 semaines</option>
              </select>
            </div>
            {everyWeeks > 0 && (
              <div>
                <label htmlFor="appointment-count" className="block text-sm font-medium text-gray-700">Nombre de séances</label>
                <input id="appointment-count" type="number" inputMode="numeric" required min={2} max={MAX_SERIES_SESSIONS} step={1} value={sessionCount}
                  onChange={(e) => setSessionCount(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500" />
              </div>
            )}
            {lastDate && <p className="text-sm text-gray-600 sm:col-span-2">Du {formatSessionDate(localDate)} au {formatSessionDate(lastDate)}, à {localStartTime}.</p>}
          </div>
        )}

        {/* RECAP SUMMARY */}
        {selectedType && (
          <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 text-xs text-gray-600 space-y-1">
            <div className="flex justify-between font-semibold text-gray-800">
              <span>Horaire de consultation :</span>
              <span>
                {localStartTime} → {calculateEndTime()} ({selectedType.durationMinutes} min)
              </span>
            </div>
            {(selectedType.bufferBeforeMinutes > 0 || selectedType.bufferAfterMinutes > 0) && (
              <div className="flex justify-between text-gray-500">
                <span>Temps réservé au praticien, préparation et pause incluses :</span>
                <span>
                  +{selectedType.bufferBeforeMinutes}m avant / +{selectedType.bufferAfterMinutes}m après
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end space-x-3 pt-4 border-t border-gray-100">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={isPending || !patientId}
            className="px-4 py-2 rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isPending ? 'Enregistrement...' : isReschedule ? 'Replanifier' : everyWeeks > 0 ? 'Confirmer les rendez-vous' : 'Confirmer le rendez-vous'}
          </button>
        </div>
      </form>
    </div>
  );
}
