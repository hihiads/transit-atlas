import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailySightings, historyDates } from './vehicleHistory.js';

test('records each vehicle and line under its Zagreb calendar day around midnight', () => {
  const before = Date.parse('2026-07-14T21:59:59Z');
  const after = Date.parse('2026-07-14T22:00:00Z');
  const bus = { type: 'bus', zetId: '3522', line: '115' };
  const sightings = dailySightings([
    { ...bus, lastUpdate: after },
    { ...bus, lastUpdate: after + 1000 },
    { ...bus, lastUpdate: before },
    { ...bus, line: '109', lastUpdate: after },
    { type: 'tram', zetId: '22140', line: '17', lastUpdate: after },
    { ...bus, line: 'N/A', lastUpdate: after },
    { ...bus, lastUpdate: after + 3000 },
    { ...bus, lastUpdate: before - 600_000 }
  ], after + 2000);

  assert.deepEqual(sightings.get('2026-07-14'), new Map([['bus_3522_115', before]]));
  assert.deepEqual(sightings.get('2026-07-15'), new Map([
    ['bus_3522_115', after], ['bus_3522_109', after], ['tram_22140_17', after]
  ]));
  assert.deepEqual(historyDates(after), { today: '2026-07-15', earliest: '2026-07-09' });
});

test('uses Zagreb calendar dates across a daylight saving change', () => {
  assert.deepEqual(historyDates(Date.parse('2026-03-28T23:00:00Z')), {
    today: '2026-03-29', earliest: '2026-03-23'
  });
  assert.deepEqual(historyDates(Date.parse('2026-03-29T22:00:00Z')), {
    today: '2026-03-30', earliest: '2026-03-24'
  });
});
