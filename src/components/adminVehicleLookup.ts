import { useEffect, useRef } from 'react';
import { zetTramModel } from '../services/zetTramModel';
import type { AdminRequest } from './AdminDashboard';

export interface VehicleLookup {
  type: 'bus' | 'tram';
  garageNumber: string;
  model: string;
  source: string;
}
type Fields = Omit<VehicleLookup, 'type'>;
const fields = ['garageNumber', 'model', 'source'] as const;

/** Every vehicle that uses this ZET ID: a tram from the model ranges, a bus from the forum fleet list. */
export async function lookupVehicle(request: AdminRequest, id: string, signal?: AbortSignal) {
  const found: VehicleLookup[] = [];
  const tramModel = zetTramModel(id);
  if (tramModel) {
    const number = Number(id);
    found.push({ type: 'tram', model: tramModel, source: '',
      garageNumber: String(number >= 100000 && number < 110000 ? number - 100000 : number) });
  }
  const { bus } = await request<{ bus: Fields | null }>(`/vehicle-lookup/${id}`, { signal }).catch(() => ({ bus: null }));
  if (bus) found.push({ type: 'bus', garageNumber: bus.garageNumber, model: bus.model ?? '', source: bus.source });
  return found;
}

/** One match is used as is. When a tram and a bus share the number, only the preferred type is used. */
export function pickVehicle(found: VehicleLookup[], preferredType?: string) {
  return found.find(item => item.type === preferredType) ?? (found.length === 1 ? found[0] : undefined);
}

/**
 * The fields to change: only those still empty or holding the previous autofilled value.
 * An autofilled value the new vehicle lacks is cleared, so a bus's forum link never stays on a tram.
 */
export function autofillFields(found: VehicleLookup, current: Partial<Fields>, previous: Partial<Fields>) {
  const next: Partial<VehicleLookup> = { type: found.type };
  for (const key of fields) {
    if (found[key] ? !current[key] || current[key] === previous[key] : current[key] && current[key] === previous[key]) {
      next[key] = found[key];
    }
  }
  return next;
}

/**
 * Looks up a typed ZET ID and fills the form with the garage number, model and source.
 * Anything typed by hand is kept.
 */
export function useVehicleAutofill(request: AdminRequest, pick: (found: VehicleLookup[]) => VehicleLookup | undefined,
  apply: (fill: (current: Partial<Fields>) => Partial<VehicleLookup>, found: VehicleLookup) => void) {
  const filled = useRef<Partial<Fields>>({});
  const timer = useRef<number>();
  const active = useRef<AbortController>();
  const latest = useRef({ pick, apply });
  latest.current = { pick, apply };

  useEffect(() => () => { window.clearTimeout(timer.current); active.current?.abort(); }, []);

  return (id: string) => {
    window.clearTimeout(timer.current);
    active.current?.abort();
    if (!/^\d{1,8}$/.test(id)) return;
    timer.current = window.setTimeout(async () => {
      const controller = new AbortController();
      active.current = controller;
      const found = latest.current.pick(await lookupVehicle(request, id, controller.signal));
      if (controller.signal.aborted || !found) return;
      const previous = filled.current;
      filled.current = { garageNumber: found.garageNumber, model: found.model, source: found.source };
      latest.current.apply(current => autofillFields(found, current, previous), found);
    }, 400);
  };
}
