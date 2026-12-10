import { servicesRunningWithin } from './servedStops.js';

/**
 * A line's directions for the timetable: per direction, its longest trip among services running in the
 * coming days, so short and depot runs do not hide stops. `data` is in-memory GTFS with stopTimesByTrip.
 */
export function routeDirections(data, routeId, today) {
  const running = servicesRunningWithin(data.calendar, data.calendarDates, today);
  const longest = new Map();
  for (const trip of data.trips) {
    if (String(trip.route_id) !== routeId || !running.has(String(trip.service_id))) continue;
    const length = data.stopTimesByTrip?.get(String(trip.trip_id))?.length ?? 0;
    const direction = String(trip.direction_id ?? trip.trip_headsign ?? '');
    if (length && length > (longest.get(direction)?.length ?? 0)) longest.set(direction, { trip, length });
  }
  return [...longest].sort(([a], [b]) => a.localeCompare(b))
    .map(([, { trip }]) => ({ headsign: trip.trip_headsign || '', tripId: String(trip.trip_id) }));
}
