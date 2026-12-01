import { useEffect, useState } from 'react';
import { api } from '../api';
import { t } from '../services/i18n';
import { Departure } from '../types';
import DelayBadge from './DelayBadge';

const REFRESH_MS = 30_000;
const SHOWN = 3;

/** Iduća tri polaska sa stajališta, osvježavaju se dok je prikazano. */
export default function StopNextDepartures({ cityId, stopId }: { cityId: string; stopId: string }) {
  const [departures, setDepartures] = useState<Departure[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setDepartures(null);
    setFailed(false);
    const load = async () => {
      try {
        const response = await api.getStopDepartures(cityId, stopId);
        if (cancelled) return;
        setDepartures(response.departures.filter(departure => departure.timestamp > Date.now()).slice(0, SHOWN));
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void load();
    const refresh = window.setInterval(() => void load(), REFRESH_MS);
    // Brojač minuta se preračunava češće nego što se podaci dohvaćaju
    const clock = window.setInterval(() => tick(count => count + 1), 15_000);
    return () => { cancelled = true; controller.abort(); window.clearInterval(refresh); window.clearInterval(clock); };
  }, [cityId, stopId]);

  if (failed && !departures) return <p className="mb-3 text-sm text-slate-600" role="status">{t("Polasci trenutačno nisu dostupni.")}</p>;
  if (!departures) return <p className="mb-3 text-sm text-slate-600" role="status">{t("Učitavam polaske…")}</p>;
  if (departures.length === 0) return <p className="mb-3 text-sm text-slate-600" role="status">{t("Nema polazaka u idućem razdoblju.")}</p>;

  return (
    <ul aria-label={t("Iduća tri polaska")} className="mb-3 divide-y divide-slate-200 rounded-xl border border-slate-200">
      {departures.map(departure => {
        const minutes = Math.ceil((departure.timestamp - Date.now()) / 60000);
        return (
          <li key={`${departure.tripId}-${departure.timestamp}`} className="flex items-center gap-3 px-3 py-2">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${departure.type === 'tram' ? 'bg-red-600' : 'bg-blue-600'}`}>{departure.route}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-800">{departure.direction}</span>
              <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                {departure.time}
                {departure.source !== 'scheduled' && <DelayBadge seconds={departure.delaySeconds} approximate={departure.source === 'estimated'} />}
              </span>
            </span>
            <span className="shrink-0 text-right text-base font-bold text-slate-800">{minutes <= 0 ? t("sada") : t("{0} min", minutes)}</span>
          </li>
        );
      })}
    </ul>
  );
}
