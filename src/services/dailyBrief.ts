import type { VehicleHistoryDay } from '../types';
import { vehicleLowFloor } from './lowFloor';

export interface DayBrief {
  vehicles: number;
  buses: number;
  trams: number;
  rare: number;
  lowFloor: number;
  highFloor: number;
  unknownModel: number;
  lines: number;
}

/** Brojke za jedan dan iz povijesti vozila; `rareIds` su ZET ID-jevi rijetkih vozila. */
export function dayBrief(vehicles: VehicleHistoryDay['vehicles'], rareIds: Set<string>): DayBrief {
  const brief: DayBrief = { vehicles: vehicles.length, buses: 0, trams: 0, rare: 0, lowFloor: 0, highFloor: 0, unknownModel: 0, lines: 0 };
  const lines = new Set<string>();
  for (const vehicle of vehicles) {
    if (vehicle.type === 'bus') brief.buses += 1;
    else brief.trams += 1;
    if (rareIds.has(vehicle.zetId)) brief.rare += 1;
    const level = vehicleLowFloor({ type: vehicle.type, zetId: vehicle.zetId, garageNumber: null });
    if (level === 'full' || level === 'partial') brief.lowFloor += 1;
    else if (level === 'none') brief.highFloor += 1;
    else if (vehicle.type === 'tram') brief.unknownModel += 1;
    for (const { line } of vehicle.lines) lines.add(line);
  }
  brief.lines = lines.size;
  return brief;
}
