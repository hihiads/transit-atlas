import { t } from '../services/i18n';
import { delayInfo, DelayTone } from '../services/delay';

const tones: Record<DelayTone, string> = {
  ok: 'bg-emerald-100 text-emerald-800',
  late: 'bg-amber-100 text-amber-900',
  severe: 'bg-rose-100 text-rose-800',
};

/** "Na vrijeme" / "Kasni 3 min" / "Ranije 2 min". `approximate` je za procjene izračunate iz položaja vozila. */
export default function DelayBadge({ seconds, approximate = false, className = '' }: { seconds: number | null | undefined; approximate?: boolean; className?: string }) {
  const info = delayInfo(seconds);
  if (!info) return null;
  const text = info.kind === 'onTime' ? t("Na vrijeme")
    : info.kind === 'late' ? (approximate ? t("Kasni ≈{0} min", info.minutes) : t("Kasni {0} min", info.minutes))
      : (approximate ? t("Ranije ≈{0} min", info.minutes) : t("Ranije {0} min", info.minutes));
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${tones[info.tone]} ${className}`}>{text}</span>;
}
