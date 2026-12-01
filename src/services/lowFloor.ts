import type { Vehicle } from '../types';
import { zetTramModel } from './zetTramModel';

/** Niskopodnost vozila: 'full' cijelom duljinom, 'partial' samo dio (npr. srednja vrata), 'none' visokopodno, null nepoznato. */
export type LowFloorLevel = 'full' | 'partial' | 'none' | null;

/**
 * Određuje niskopodnost iz vrste i modela vozila. Tramvaji se razlikuju po modelu (iz garažnog broja),
 * a ZET-ova gradska autobusna flota je niskopodna ili niskoulazna.
 */
export function lowFloorLevel(type: Vehicle['type'], tramModel: string | null): LowFloorLevel {
  if (type === 'bus') return 'full';
  if (type !== 'tram' || !tramModel) return null;
  if (/TMK 2[234]00/.test(tramModel)) return 'full';
  if (/TMK 2100/.test(tramModel)) return 'partial';
  if (/Tatra|GT6M/.test(tramModel)) return 'none';
  return null;
}

export function vehicleLowFloor(vehicle: Pick<Vehicle, 'type' | 'zetId' | 'garageNumber'>): LowFloorLevel {
  return lowFloorLevel(vehicle.type, vehicle.type === 'tram' ? zetTramModel(vehicle.zetId || vehicle.garageNumber) : null);
}

/** Za filtar "niskopodna vozila": vozila u koja se može ući bez stepenica bar na jednim vratima. */
export function isStepFree(vehicle: Pick<Vehicle, 'type' | 'zetId' | 'garageNumber'>) {
  const level = vehicleLowFloor(vehicle);
  return level === 'full' || level === 'partial';
}
