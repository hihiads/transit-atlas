import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { deliverEmail } from './deliverEmail.js';

test('in the background the response does not wait for a slow email', async () => {
  let finished = false;
  const started = Date.now();
  const result = await deliverEmail(async () => { await delay(300); finished = true; return true; });
  assert.equal(result, undefined);
  assert.ok(Date.now() - started < 150, 'returned before the email was sent');
  assert.equal(finished, false);
  await delay(400);
  assert.equal(finished, true);
});

test('a failing background email is logged and rolled back, never thrown to the caller', async () => {
  const logged = [];
  let rolledBack = false;
  await deliverEmail(async () => {
    try { throw Object.assign(new Error('smtp down'), { name: 'SmtpError' }); } catch (error) { rolledBack = true; throw error; }
  }, { log: (...args) => logged.push(args) });
  await delay(20);
  assert.equal(rolledBack, true);
  assert.deepEqual(logged, [['Email delivery failed:', 'SmtpError']]);
});

test('in development the caller waits for the result and sees errors', async () => {
  assert.equal(await deliverEmail(async () => true, { wait: true }), true);
  assert.equal(await deliverEmail(async () => false, { wait: true }), false);
  await assert.rejects(deliverEmail(async () => { throw new Error('boom'); }, { wait: true }), /boom/);
});

test('the same task body runs in both modes', async () => {
  let runs = 0;
  await deliverEmail(async () => { runs++; }, { wait: true });
  await deliverEmail(async () => { runs++; });
  await delay(10);
  assert.equal(runs, 2);
});
