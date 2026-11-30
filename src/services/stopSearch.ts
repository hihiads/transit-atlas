import type { Stop } from '../types';

export interface StopGroup {
  /** Ime kako ga prikazujemo (iz prvog stajališta u grupi) */
  name: string;
  /** Stajališta istog imena (npr. dva smjera ili perona) */
  stops: Stop[];
}

/** Malim slovima, bez dijakritika (č, ć, š, ž, đ → c, c, s, z, d) i bez suvišnih razmaka. */
export function normalizeName(value: string) {
  return value
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function rank(name: string, query: string, tokens: string[]) {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.split(' ').some(word => word.startsWith(query))) return 2;
  return tokens.every(token => name.includes(token)) ? 3 : -1;
}

/**
 * Traži stajališta po imenu. Svaka riječ upita mora se pojaviti u imenu (bilo gdje), a bolje se
 * rangiraju točan naziv, naziv koji počinje upitom i riječ koja počinje upitom.
 * Stajališta s istim imenom spajaju se u jednu grupu.
 */
export function searchStops(stops: Stop[], query: string, limit = 8): StopGroup[] {
  const normalizedQuery = normalizeName(query);
  if (normalizedQuery.length < 2) return [];
  const tokens = normalizedQuery.split(' ');
  const groups = new Map<string, { group: StopGroup; rank: number }>();
  for (const stop of stops) {
    const name = normalizeName(stop.name);
    const found = groups.get(name);
    if (found) { found.group.stops.push(stop); continue; }
    const score = rank(name, normalizedQuery, tokens);
    if (score >= 0) groups.set(name, { group: { name: stop.name, stops: [stop] }, rank: score });
  }
  return [...groups.values()]
    .sort((a, b) => a.rank - b.rank || a.group.name.localeCompare(b.group.name, 'hr'))
    .slice(0, limit)
    .map(entry => entry.group);
}

/** Stajalište iz grupe najbliže zadanoj točki (ravna aproksimacija je dovoljna unutar grada). */
export function nearestStop(group: StopGroup, origin: [number, number]) {
  const k = Math.cos((origin[0] * Math.PI) / 180);
  let best = group.stops[0];
  let bestDistance = Infinity;
  for (const stop of group.stops) {
    const distance = Math.hypot(stop.lat - origin[0], (stop.lon - origin[1]) * k);
    if (distance < bestDistance) { best = stop; bestDistance = distance; }
  }
  return best;
}
