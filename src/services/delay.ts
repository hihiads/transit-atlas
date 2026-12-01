// Kašnjenje u sekundama (pozitivno = kasni) pretvara se u opis koji sučelje prevodi.
// Ispod 90 s smatra se da vozilo vozi na vrijeme.

export type DelayTone = 'ok' | 'late' | 'severe';
export interface DelayInfo {
  kind: 'onTime' | 'late' | 'early';
  minutes: number;
  tone: DelayTone;
}

export const ON_TIME_SECONDS = 90;

export function delayInfo(seconds: number | null | undefined): DelayInfo | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  if (Math.abs(seconds) < ON_TIME_SECONDS) return { kind: 'onTime', minutes: 0, tone: 'ok' };
  const minutes = Math.round(Math.abs(seconds) / 60);
  if (seconds < 0) return { kind: 'early', minutes, tone: 'ok' };
  return { kind: 'late', minutes, tone: minutes >= 5 ? 'severe' : 'late' };
}
