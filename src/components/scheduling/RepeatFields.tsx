'use client';

import { REPEAT_RHYTHMS, repeatCount, repeatDates, type RepeatChoice } from '@/lib/scheduling/repeat';
import { formatSessionDate, MAX_SERIES_SESSIONS } from '@/lib/scheduling/series';

interface RepeatFieldsProps {
  id: string;
  value: RepeatChoice;
  onChange: (value: RepeatChoice) => void;
  /** Première date (AAAA-MM-JJ) ; vide tant qu'elle n'est pas choisie. */
  firstDate: string;
  labelClassName: string;
  inputClassName: string;
}

/** « Répéter » et « Nombre de fois », avec la date de fin annoncée. */
export default function RepeatFields({ id, value, onChange, firstDate, labelClassName, inputClassName }: RepeatFieldsProps) {
  const count = repeatCount(value);
  const last = value.rhythm && firstDate && count ? repeatDates(firstDate, value.rhythm, count).at(-1) : null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor={`${id}-rhythm`} className={labelClassName}>Répéter</label>
        <select id={`${id}-rhythm`} value={value.rhythm} onChange={(event) => onChange({ ...value, rhythm: event.target.value as RepeatChoice['rhythm'] })} className={inputClassName}>
          <option value="">Une seule fois</option>
          {REPEAT_RHYTHMS.map((rhythm) => <option key={rhythm.code} value={rhythm.code}>{rhythm.label}</option>)}
        </select>
      </div>
      {value.rhythm && (
        <div>
          <label htmlFor={`${id}-count`} className={labelClassName}>Nombre de fois</label>
          <input id={`${id}-count`} type="number" inputMode="numeric" required min={2} max={MAX_SERIES_SESSIONS} step={1} value={value.count}
            onChange={(event) => onChange({ ...value, count: event.target.value })} className={inputClassName} />
        </div>
      )}
      {value.rhythm && !firstDate && <p className="text-sm text-gray-600 sm:col-span-2">Choisissez d’abord la date de début.</p>}
      {last && <p className="text-sm text-gray-600 sm:col-span-2">Du {formatSessionDate(firstDate)} au {formatSessionDate(last)} {last.slice(0, 4)}.</p>}
    </div>
  );
}
