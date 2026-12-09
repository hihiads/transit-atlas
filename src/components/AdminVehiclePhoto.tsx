import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../services/i18n';
import { AdminSection, type AdminRequest } from './AdminDashboard';
import { pickVehicle, useVehicleAutofill } from './adminVehicleLookup';

const endpoint = '/vehicle-photo-uploads';
const input = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

export default function AdminVehiclePhoto({ request }: { request: AdminRequest }) {
  const [id, setId] = useState('');
  const [model, setModel] = useState('');
  const [file, setFile] = useState<File>();
  const [progress, setProgress] = useState<number>();
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController>();

  const [autofill, notFound] = useVehicleAutofill(request, found => pickVehicle(found),
    fill => setModel(current => fill({ garageNumber: '', model: current, source: '' }).model ?? current));

  useEffect(() => () => active.current?.abort(), []);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || active.current) return;
    if (!file.size || file.size > 1_000_000_000) {
      setMessage(t("Fotografija smije imati najviše 1 GB."));
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setProgress(0);
    setMessage('');
    let path;
    try {
      const { token, chunkBytes } = await request<{ token: string; chunkBytes: number }>(endpoint, {
        method: 'POST', signal, body: JSON.stringify({ id: id.trim(), model: model.trim(), bytes: file.size })
      });
      path = `${endpoint}/${token}`;
      for (let offset = 0; offset < file.size; offset += chunkBytes) {
        const end = Math.min(file.size, offset + chunkBytes);
        await request(`${path}/${offset}`, {
          method: 'PUT', signal, headers: { 'Content-Type': 'application/octet-stream' }, body: file.slice(offset, end)
        });
        setProgress(Math.floor(end * 100 / file.size));
      }
      await request(`${path}/finish`, { method: 'POST', signal });
      path = undefined;
      setFile(undefined);
      if (fileInput.current) fileInput.current.value = '';
      setMessage(t("Fotografija je spremljena."));
    } catch (error) {
      setMessage(signal.aborted ? t("Učitavanje je prekinuto.") : error instanceof Error ? error.message : t("Zahtjev nije uspio."));
    } finally {
      if (path) void request(path, { method: 'DELETE', keepalive: true }).catch(() => {});
      active.current = undefined;
      setProgress(undefined);
    }
  }

  return <AdminSection title="Fotografija vozila" open>
    <form className="space-y-3" onSubmit={upload}>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={progress !== undefined}>
        <label className="text-sm">{t("ZET ID")}<input className={input} inputMode="numeric" pattern="[0-9]{1,8}" required value={id} onChange={event => { setId(event.target.value); autofill(event.target.value.trim()); }} />{notFound && <span role="status" className="mt-1 block text-xs font-semibold text-red-700">{t("Vozilo nije pronađeno.")}</span>}</label>
        <label className="text-sm">{t("Model")}<input className={input} maxLength={80} required value={model} onChange={event => setModel(event.target.value)} /></label>
        <label className="text-sm sm:col-span-2">{t("Fotografija vozila")}
          <input ref={fileInput} className={input} type="file" accept="image/jpeg,image/png,image/webp" required onChange={event => setFile(event.target.files?.[0])} />
        </label>
        <p className="text-xs text-slate-600 sm:col-span-2">{t("JPG, PNG ili WebP do 1 GB i 50 megapiksela.")}</p>
        <button className="w-fit rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{t("Učitaj fotografiju")}</button>
      </fieldset>
      {progress !== undefined && <div className="flex flex-wrap items-center gap-3 text-sm">
        <progress value={progress} max={100} aria-label={t("Napredak učitavanja")} />
        <span role="status">{progress === 100 ? t("Obrađujem fotografiju…") : `${progress}%`}</span>
        {progress < 100 && <button type="button" className="rounded border border-slate-300 px-2 py-1" onClick={() => active.current?.abort()}>{t("Odustani")}</button>}
      </div>}
      {message && <p className="text-sm text-slate-700" role="status">{message}</p>}
    </form>
  </AdminSection>;
}
