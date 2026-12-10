import { isZetTramId } from './zetTramIds.js';

export function zetVehicleId(entityId, descriptor) {
  return (/^\d{1,8}$/.test(descriptor?.id ?? '') ? descriptor.id : null) ||
    /^[A-Z0-9]+_(\d{1,8})$/.exec(entityId)?.[1] ||
    (/^\d{1,8}$/.test(descriptor?.label ?? '') ? descriptor.label : null);
}

/**
 * Tram or bus from the vehicle itself, so a bus standing in on a tram line (or the reverse) shows as what it is:
 * a tram's ZET ID is "10" + garage number (or TMK 2200 22100–22140), any other numeric ID is a bus.
 * Without an ID the line's GTFS route_type decides.
 */
export function zetVehicleType(fleetId, routeType) {
  if (fleetId) return isZetTramId(fleetId) ? 'tram' : 'bus';
  return routeType === 0 ? 'tram' : routeType === 3 ? 'bus' : 'unknown';
}
