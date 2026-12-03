import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AdminRequest } from './AdminDashboard';
import DailyBrief from './DailyBrief';
import { locale, t } from '../services/i18n';

interface UsageDay {
  day: string;
  uniqueIps: number;
  activeAccounts: number;
}

interface Campaign {
  _id: string;
  subject: string;
  recipients: number;
  state: 'sending' | 'done';
  sent: number;
  failed: number;
  uncertain: number;
}

interface EmailStatus {
  emailConfigured: boolean;
  recipients: number;
  campaign: Campaign | null;
}

interface Overview {
  signedIn: { email: string; sessions: number }[];
  days: UsageDay[];
  recentAccounts: { email: string; days: number; activeToday: boolean }[];
  email: EmailStatus;
}

const card = 'rounded-2xl border border-slate-200 bg-white p-6 shadow-sm';
const field = 'mt-2 block w-full rounded-lg border border-slate-400 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100';
const button = 'rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400';
const dayFormat = new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Zagreb', dateStyle: 'short' });
const count = new Intl.NumberFormat(locale);

export default function AdminOverview({ request }: { request: AdminRequest }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setOverview(await request<Overview>('/overview'));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [request]);

  return <div className="space-y-5">
    {overview && <DailyBrief request={request} days={overview.days} />}
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("Prijavljeni korisnici")}</h2>
        <button type="button" className={button} disabled={loading} onClick={refresh}>{loading ? t("Učitavam…") : t("Osvježi pregled")}</button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
      {overview && <>
        <p className="mt-2 text-sm text-slate-600">{t("Računi s važećom sesijom")} <strong className="text-slate-900">{count.format(overview.signedIn.length)}</strong></p>
        {overview.signedIn.length > 0 ? <ul className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {overview.signedIn.map(account => <li key={account.email} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
            <span className="break-all">{account.email}</span>
            <span className="shrink-0 text-slate-600">{t("Sesije {0}", count.format(account.sessions))}</span>
          </li>)}
        </ul> : <p className="mt-2 text-sm text-slate-600">{t("Trenutačno nema važećih sesija.")}</p>}
      </>}
    </section>
    {overview && <>
      <section className={card}>
        <h2 className="text-lg font-semibold">{t("Dnevna aktivnost")}</h2>
        <p className="mt-2 text-sm text-slate-600">{t("Prikaz obuhvaća do sedam dana. Korištenje karte ili voznog reda bilježi se jednom dnevno po IP-u i jednom po prijavljenom računu, prema zagrebačkom vremenu. Više osoba na istoj mreži može dijeliti IP.")}</p>
        <table className="mt-4 w-full text-left text-sm tabular-nums">
          <thead className="bg-slate-50 text-slate-700"><tr>
            <th scope="col" className="px-2 py-2">{t("Dan")}</th>
            <th scope="col" className="px-2 py-2 text-right">{t("Jedinstveni IP-jevi")}</th>
            <th scope="col" className="px-2 py-2 text-right">{t("Aktivni računi")}</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{overview.days.map((day, index) => <tr key={day.day}>
            <th scope="row" className="px-2 py-2 font-medium">{index === 0 ? t("Danas") : dayFormat.format(new Date(day.day))}</th>
            <td className="px-2 py-2 text-right">{count.format(day.uniqueIps)}</td>
            <td className="px-2 py-2 text-right">{count.format(day.activeAccounts)}</td>
          </tr>)}</tbody>
        </table>
        {overview.recentAccounts.length > 0 && <details className="mt-4 rounded-lg border border-slate-200 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold">{t("Učestalost korištenja po računu")}</summary>
          <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto">
            {overview.recentAccounts.map(account => <li key={account.email} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
              <span className="break-all">{account.email}</span>
              <span className="text-slate-600">{t("{0} od {1} dana", account.days, overview.days.length)}{account.activeToday && ` · ${t("aktivan danas")}`}</span>
            </li>)}
          </ul>
        </details>}
      </section>
      <AnnouncementForm request={request} status={overview.email} />
    </>}
  </div>;
}

function AnnouncementForm({ request, status }: { request: AdminRequest; status: EmailStatus }) {
  const [email, setEmail] = useState(status);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef<string>();
  const sending = email.campaign?.state === 'sending';

  useEffect(() => { setEmail(status); }, [status]);
  useEffect(() => {
    if (!sending) return;
    const timer = window.setInterval(() => {
      request<EmailStatus>('/announcements').then(setEmail).catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [request, sending]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subject.trim() || !text.trim() || !email.emailConfigured || !email.recipients || sending || busy) return;
    if (!window.confirm(t("Pošalji „{0}” na {1} potvrđenih adresa?", subject.trim(), count.format(email.recipients)))) return;
    setBusy(true);
    setError('');
    requestId.current ||= crypto.randomUUID();
    try {
      const result = await request<{ campaign: Campaign }>('/announcements', {
        method: 'POST',
        body: JSON.stringify({ id: requestId.current, subject, text, recipients: email.recipients })
      });
      setEmail(current => ({ ...current, campaign: result.campaign }));
      setSubject('');
      setText('');
      requestId.current = undefined;
    } catch (cause) {
      setError((cause as Error).message);
      const status = await request<EmailStatus>('/announcements').catch(() => null);
      if (status) setEmail(status);
    } finally {
      setBusy(false);
    }
  }

  const campaign = email.campaign;
  return <section className={card}>
    <h2 className="text-lg font-semibold">{t("Masovno slanje emaila")}</h2>
    <p className="mt-2 text-sm text-slate-600">{t("Servisne obavijesti šalju se pojedinačno svim računima s potvrđenom adresom. Primatelja je {0}.", count.format(email.recipients))}</p>
    {!email.emailConfigured && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t("Za slanje postavite {0} i {1} na poslužitelju.", "RESEND_API_KEY", "ANNOUNCEMENT_EMAIL_FROM")}</p>}
    {campaign && <div className="mt-4 space-y-1 rounded-lg bg-slate-50 p-3 text-sm" aria-live="polite">
      <p className="break-words font-semibold">{campaign.subject} · {sending ? t("Slanje u tijeku") : t("Slanje završeno")}</p>
      <p>{t("Prihvaćeno za slanje {0} od {1} · Neuspjelo {2} · Nepotvrđen ishod {3}", campaign.sent, campaign.recipients, campaign.failed, campaign.uncertain)}</p>
      {!sending && campaign.recipients > campaign.sent + campaign.failed + campaign.uncertain && <p>{t("Preskočeno {0}", campaign.recipients - campaign.sent - campaign.failed - campaign.uncertain)}</p>}
    </div>}
    <form onSubmit={send} className="mt-4 space-y-4">
      <label className="block text-sm font-medium">{t("Naslov")}
        <input className={field} required maxLength={150} value={subject} onChange={event => { setSubject(event.target.value); requestId.current = undefined; }} />
      </label>
      <label className="block text-sm font-medium">{t("Poruka")}
        <textarea className={field} rows={5} required maxLength={2000} value={text} onChange={event => { setText(event.target.value); requestId.current = undefined; }} />
      </label>
      <button className={button} disabled={busy || sending || !email.emailConfigured || !email.recipients || !subject.trim() || !text.trim()}>{busy ? t("Spremam…") : t("Pošalji obavijest")}</button>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    </form>
  </section>;
}
