import { useCallback, useEffect, useState } from 'react';
import { Stop } from '../types';

// Omiljeno se sprema samo na ovom uređaju (localStorage); ne treba račun ni backend.
const STORAGE_KEY = 'transit-atlas-favorites';
const MAX_ITEMS = 40;

export interface Favorites {
  lines: string[];
  stops: Stop[];
}

const EMPTY: Favorites = { lines: [], stops: [] };

function isStop(value: unknown): value is Stop {
  if (!value || typeof value !== 'object') return false;
  const stop = value as Record<string, unknown>;
  return typeof stop.id === 'string' && typeof stop.name === 'string' && Number.isFinite(stop.lat) && Number.isFinite(stop.lon);
}

export function readFavorites(): Favorites {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!value || typeof value !== 'object') return EMPTY;
    const { lines, stops } = value as { lines?: unknown; stops?: unknown };
    return {
      lines: Array.isArray(lines) ? lines.filter((line): line is string => typeof line === 'string').slice(0, MAX_ITEMS) : [],
      stops: Array.isArray(stops) ? stops.filter(isStop).slice(0, MAX_ITEMS) : [],
    };
  } catch {
    return EMPTY;
  }
}

function writeFavorites(favorites: Favorites) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
  } catch {
    // Privatni način rada ili puna pohrana: omiljeno ostaje samo u ovoj sesiji
  }
}

/** Dodaje ili uklanja liniju; nove linije idu na početak popisa. */
export function toggleLine(favorites: Favorites, line: string): Favorites {
  if (!line) return favorites;
  const lines = favorites.lines.includes(line)
    ? favorites.lines.filter(item => item !== line)
    : [line, ...favorites.lines].slice(0, MAX_ITEMS);
  return { ...favorites, lines };
}

/** Sprema samo podatke potrebne za otvaranje stajališta (ne cijeli objekt iz API-ja). */
export function toggleStop(favorites: Favorites, stop: Stop): Favorites {
  const stops = favorites.stops.some(item => item.id === stop.id)
    ? favorites.stops.filter(item => item.id !== stop.id)
    : [{ id: stop.id, name: stop.name, lat: stop.lat, lon: stop.lon, code: stop.code ?? null, cityId: stop.cityId }, ...favorites.stops].slice(0, MAX_ITEMS);
  return { ...favorites, stops };
}

export function useFavorites() {
  const [favorites, setFavorites] = useState<Favorites>(readFavorites);

  // Drugi tab mijenja isti localStorage
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY || event.key === null) setFavorites(readFavorites()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = useCallback((change: (current: Favorites) => Favorites) => {
    setFavorites(current => {
      const next = change(current);
      if (next !== current) writeFavorites(next);
      return next;
    });
  }, []);

  return {
    favorites,
    toggleLine: useCallback((line: string) => update(current => toggleLine(current, line)), [update]),
    toggleStop: useCallback((stop: Stop) => update(current => toggleStop(current, stop)), [update]),
  };
}
