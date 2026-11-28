import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { locale, t } from '../services/i18n';
import type { VehicleHistoryDay } from '../types';

const time = new Intl.DateTimeFormat(locale, {
  timeZone: 'Europe/Zagreb', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const types = { all: 'Sve', bus: 'Autobusi', tram: 'Tramvaji' } as const;

export default function VehicleHistory() {
  const [date, setDate] = useState('');
  const [type, setType] = useState<keyof typeof types>('all');
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<VehicleHistoryDay>();
  const [failedDate, setFailedDate] = useState<string>();

  useEffect(() => { document.title = `${t("Povijest vozila")} – Transitly`; }, []);

  useEffect(() => {
    const controller = new AbortController();
    setFailedDate(undefined);
    api.getVehicleHistory(date, controller.signal)
      .then(day => { if (!controller.signal.aborted) setHistory(day); })
      .catch(() => { if (!controller.signal.aborted) setFailedDate(date); });
    return () => controller.abort();
  }, [date]);

  const day = history && history.date === (date || history.today) ? history : undefined;
  const search = query.trim().toLowerCase();
  const vehicles = day?.vehicles.filter(vehicle =>
    (type === 'all' || vehicle.type === type) &&
    (!search || vehicle.zetId.includes(search) || vehicle.lines.some(({ line }) => line.toLowerCase() === search))
  ) ?? [];
  const changeDate = (event: FormEvent<HTMLInputElement>) => setDate(event.currentTarget.value);

  return (
    <main className="h-full overflow-y-auto bg-slate-50 px-4 py-5 text-slate-900 sm:py-8">
      <article className="mx-auto max-w-3xl">
        <a href="/" className="text-sm font-semibold text-blue-800 underline">{t("← Natrag na Transitly")}</a>
        <h1 className="mt-4 text-2xl font-bold">{t("Povijest vozila")}</h1>
        <p className="mt-1 text-sm text-slate-600">{t("ZET vozila zabilježena od 00:00 do 23:59 po zagrebačkom vremenu.")}{' '}
          {t("Bilježenje traje dok je servis aktivan.")}</p>

        <div className="my-4 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <label className="min-w-0 text-sm font-medium">
            {t("Datum")}
            <input type="date" value={date || history?.today || ''} min={history?.earliest} max={history?.today}
              disabled={!history} onChange={changeDate} onInput={changeDate}
              className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-base" />
          </label>
          <label className="text-sm font-medium">
            {t("Vrsta vozila")}
            <select value={type} onChange={event => setType(event.target.value as keyof typeof types)}
              className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-base">
              {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </label>
          <label className="min-w-32 flex-1 text-sm font-medium">
            {t("Broj linije ili ZET ID")}
            <input type="search" value={query} onChange={event => setQuery(event.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-base" />
          </label>
        </div>

        {failedDate === date || day?.available === false
          ? <p role="status" className="text-sm text-slate-600">{t("Povijest vozila trenutačno nije dostupna.")}</p>
          : !day ? <p role="status" className="text-sm text-slate-600">{t("Učitavam povijest vozila…")}</p>
          : vehicles.length === 0 ? <p role="status" className="text-sm text-slate-600">
            {day.vehicles.length ? t("Nema vozila za odabrane filtre.") : t("Za taj dan još nema zabilježenih vozila.")}
          </p> : <>
            <p role="status" className="mb-2 text-sm font-medium text-slate-700">{t("Broj vozila: {0}", vehicles.length)}</p>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3">
              {vehicles.map(vehicle => <li key={`${vehicle.type}-${vehicle.zetId}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
                <span className="font-semibold">{t(vehicle.type === 'bus' ? "Autobus" : "Tramvaj")} · {vehicle.zetId}</span>
                <span className="flex-1 text-slate-700">{t("Linije")} {vehicle.lines.map(({ line }) => line).join(', ')}</span>
                <span className="text-slate-600">{t("Prvi put viđeno u {0}", time.format(vehicle.firstSeenAt))}</span>
              </li>)}
            </ul>
          </>}
      </article>
    </main>
  );
}
