import assert from 'node:assert/strict';
import test from 'node:test';
import { busFleetStatus, getBusFleetEntry, importBusFleet, setBusFleetStore } from './busRegistrations.js';

const post = (id, rows) => `<div class="inner" data-msgid="${id}">${['garažni broj -- tablica', ...rows].join('<br>')}</div>`;
const page = [
  post('29388', ['101 -- ZG-8924-KK -- MAN Lion&#39;s City NL 323']),
  post('29389', ['437 -- ZG-1937-KM -- Mercedes Benz Citaro C2']),
  post('226485', ['341 -- ZG-3852-JT -- MAN NL 313 LION&#39;S CITY'])
].join('');

test('a blocked forum falls back to the saved list, imports are saved, and the forum is asked at most every 6 hours', async t => {
  let forumCalls = 0;
  const blockedForum = async () => {
    forumCalls++;
    return new Response('<title>Checking your browser before accessing. Just a moment...</title>', { status: 403, headers: { 'content-type': 'text/html' } });
  };
  const errors = t.mock.method(console, 'error', () => {});

  const saved = [];
  setBusFleetStore({
    load: async () => ({ entries: [['359', { registrationNumber: 'ZG-1111-AA', depot: 'Dubrava', model: 'Saved model' }]], savedAt: new Date(Date.now() - 7 * 3600_000) }),
    save: async record => { saved.push(record); }
  }, blockedForum);

  assert.deepEqual(await getBusFleetEntry('359'), { registrationNumber: 'ZG-1111-AA', depot: 'Dubrava', model: 'Saved model' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(forumCalls, 1, 'a 7-hour-old saved list is refreshed once');
  assert.match(String(errors.mock.calls.at(-1)?.arguments.join(' ')), /HTTP 403/);
  await getBusFleetEntry('359');
  assert.equal(forumCalls, 1, 'no new forum request after a refusal');

  assert.equal(await importBusFleet('<html>not the topic</html>'), 0);
  assert.equal(await importBusFleet(page), 3);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].origin, 'import');
  assert.deepEqual(new Map(saved[0].entries).get('437'), { registrationNumber: 'ZG-1937-KM', depot: 'Dubrava', model: 'Mercedes Benz Citaro C2' });
  assert.equal((await getBusFleetEntry('437')).registrationNumber, 'ZG-1937-KM');
  assert.equal(await getBusFleetEntry('359'), null, 'the import replaces the old list');
  assert.equal((await busFleetStatus()).count, 3);
  assert.equal(forumCalls, 1, 'a fresh import is not followed by a forum request');
});
