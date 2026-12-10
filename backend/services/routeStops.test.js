import assert from 'node:assert/strict';
import test from 'node:test';
import { routeDirections } from './routeStops.js';

test('each direction uses the longest trip of a service running soon', () => {
  const calendar = [
    { service_id: 'now', start_date: '20261201', end_date: '20261231', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '1', sunday: '1' },
    { service_id: 'old', start_date: '20250101', end_date: '20250131', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '1', sunday: '1' }
  ];
  const trips = [
    { trip_id: 'out-short', route_id: '8', service_id: 'now', direction_id: '0', trip_headsign: 'Zapruđe' },
    { trip_id: 'out-long', route_id: '8', service_id: 'now', direction_id: '0', trip_headsign: 'Kamenarka' },
    { trip_id: 'out-old', route_id: '8', service_id: 'old', direction_id: '0', trip_headsign: 'Stari' },
    { trip_id: 'back', route_id: '8', service_id: 'now', direction_id: '1', trip_headsign: 'Mihaljevac' },
    { trip_id: 'other', route_id: '14', service_id: 'now', direction_id: '0', trip_headsign: 'Zapruđe' }
  ];
  const stopTimesByTrip = new Map([
    ['out-short', [0, 1, 1, 2]], ['out-long', [0, 1, 1, 2, 2, 3]], ['out-old', [0, 1, 1, 2, 2, 3, 3, 4]],
    ['back', [2, 1, 0, 2]], ['other', [0, 1]]
  ]);
  const data = { calendar, calendarDates: [], trips, stopTimesByTrip };
  assert.deepEqual(routeDirections(data, '8', { year: 2026, month: 12, day: 10 }), [
    { headsign: 'Kamenarka', tripId: 'out-long' },
    { headsign: 'Mihaljevac', tripId: 'back' }
  ]);
  assert.deepEqual(routeDirections(data, '99', { year: 2026, month: 12, day: 10 }), []);
});
