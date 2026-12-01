import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveServiceDay, tripStopEtas } from './tripEta.js';

const now = 1_000_000_000_000;
const min = 60_000;
const stops = [
  { id: 'a', sequence: 1, status: 'passed' },
  { id: 'b', sequence: 2, status: 'current' },
  { id: 'c', sequence: 3, status: 'upcoming' },
  { id: 'd', sequence: 4, status: 'upcoming' },
];
const scheduled = new Map([[1, now - 4 * min], [2, now], [3, now + 3 * min], [4, now + 6 * min]]);
const none = () => undefined;

test('uses the live prediction for a stop and carries its delay to later stops', () => {
  const updates = { c: { timestamp: now + 5 * min, delay: null, scheduleRelationship: 0 } };
  const result = tripStopEtas({ stops, scheduled, stopUpdate: id => updates[id], tripDelay: null, now });
  assert.equal(result[0].eta, null);
  assert.deepEqual(result.slice(1).map(s => [s.eta, s.etaSource]), [[now, 'scheduled'], [now + 5 * min, 'live'], [now + 8 * min, 'live']]);
});

test('uses the trip delay when there are no stop predictions', () => {
  const result = tripStopEtas({ stops, scheduled, stopUpdate: none, tripDelay: 120, now });
  assert.deepEqual(result.slice(1).map(s => [s.eta, s.etaSource]), [[now + 2 * min, 'live'], [now + 5 * min, 'live'], [now + 8 * min, 'live']]);
});

test('without live data, a vehicle behind schedule shifts later stops by the delay it already has', () => {
  const late = new Map([[2, now - 2 * min], [3, now + 1 * min], [4, now + 4 * min]]);
  const result = tripStopEtas({ stops, scheduled: late, stopUpdate: none, tripDelay: null, now });
  assert.deepEqual(result.slice(1).map(s => [s.eta, s.etaSource]), [[now, 'estimated'], [now + 3 * min, 'estimated'], [now + 6 * min, 'estimated']]);
});

test('skipped stops have no time and stops without a schedule have no estimate', () => {
  const result = tripStopEtas({
    stops, scheduled: new Map([[2, now], [4, now + 6 * min]]),
    stopUpdate: id => id === 'd' ? { timestamp: null, delay: null, scheduleRelationship: 1 } : undefined, tripDelay: null, now
  });
  assert.deepEqual(result.slice(1).map(s => [s.eta, s.etaSource]), [[now, 'scheduled'], [null, null], [null, 'skipped']]);
});

test('an early live prediction never shows a time in the past', () => {
  const result = tripStopEtas({ stops, scheduled, stopUpdate: id => id === 'c' ? { timestamp: now - min, delay: null, scheduleRelationship: 0 } : undefined, tripDelay: null, now });
  assert.equal(result[2].eta, now);
});

test('picks the service day whose time is closest to now (trips after midnight)', () => {
  const day = 86_400_000;
  const today = seconds => now - 2 * 3600_000 + seconds * 1000; // "danas" počinje prije 2 h
  const yesterday = seconds => today(seconds) - day;
  // 25:00 po jučerašnjem voznom redu = 1 h od početka danas
  const result = resolveServiceDay(new Map([[1, 25 * 3600], [2, 25 * 3600 + 300]]), 25 * 3600, [today, yesterday], now);
  assert.equal(result.get(1), yesterday(25 * 3600));
  assert.equal(result.get(2) - result.get(1), 300_000);
});
