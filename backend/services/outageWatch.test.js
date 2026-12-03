import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOutageWatch } from './outageWatch.js';

const minute = 60_000;

function setup(extra = {}) {
  const state = { zet: true, hzpp: true };
  const messages = [];
  const closed = [];
  const check = createOutageWatch({
    services: [
      { name: 'ZET vozni red', critical: true, healthy: () => state.zet },
      { name: 'HŽPP vozni red', healthy: () => state.hzpp }
    ],
    failAfterMs: 10 * minute,
    notify: async message => { messages.push(message); },
    setAutoClosed: async (value, reason) => { closed.push([value, reason]); },
    ...extra
  });
  return { state, messages, closed, check };
}

test('a short outage is not reported and does not close the site', async () => {
  const { state, messages, closed, check } = setup();
  state.zet = false;
  await check(0);
  await check(9 * minute);
  assert.deepEqual(messages, []);
  assert.deepEqual(closed, []);
});

test('a critical outage is reported once and closes the site once', async () => {
  const { state, messages, closed, check } = setup();
  state.zet = false;
  await check(0);
  await check(10 * minute);
  await check(11 * minute);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /ZET vozni red: nema podataka/);
  assert.match(messages[0], /Stranica se zatvara/);
  assert.deepEqual(closed, [[true, 'ZET vozni red']]);
});

test('recovery reports the service and reopens an auto-closed site', async () => {
  const { state, messages, closed, check } = setup();
  state.zet = false;
  await check(0);
  await check(10 * minute);
  state.zet = true;
  await check(12 * minute);
  assert.equal(messages.length, 2);
  assert.match(messages[1], /ZET vozni red: vraćeno/);
  assert.deepEqual(closed, [[true, 'ZET vozni red'], [false, '']]);
});

test('a non-critical outage is reported but never closes the site', async () => {
  const { state, messages, closed, check } = setup();
  state.hzpp = false;
  await check(0);
  await check(10 * minute);
  assert.equal(messages.length, 1);
  assert.doesNotMatch(messages[0], /zatvara/);
  assert.deepEqual(closed, []);
});

test('after a restart, a site closed by the watch is reopened once the service is back', async () => {
  const { closed, check } = setup({ autoClosed: true });
  assert.equal(await check(0), false);
  assert.deepEqual(closed, [[false, '']]);
});

test('a failed close is retried on the next check', async () => {
  let attempts = 0;
  const { state, closed, check } = setup({
    setAutoClosed: async (value, reason) => {
      attempts += 1;
      if (attempts === 1) throw new Error('database down');
      closed.push([value, reason]);
    }
  });
  state.zet = false;
  await check(0);
  await assert.rejects(check(10 * minute), /database down/);
  assert.equal(await check(11 * minute), true);
  assert.deepEqual(closed, [[true, 'ZET vozni red']]);
});
