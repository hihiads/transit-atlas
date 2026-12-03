import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import dashboardRoutes from './dashboard.js';

const smtpKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];

// Calls the admin test-mail route with the given SMTP environment, then restores the process environment
async function postOpsAlertTest(env) {
  const saved = { ...process.env };
  for (const key of smtpKeys) delete process.env[key];
  Object.assign(process.env, env);
  const app = express();
  app.use('/dashboard', dashboardRoutes);
  const server = await new Promise(resolve => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
  });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/dashboard/ops-alert-test`, { method: 'POST' });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
    for (const key of smtpKeys) delete process.env[key];
    Object.assign(process.env, saved);
  }
}

test('without SMTP settings the test route answers sent:false', async () => {
  const { status, body } = await postOpsAlertTest({});
  assert.equal(status, 200);
  assert.deepEqual(body, { sent: false });
});

test('an unreachable SMTP server answers 502 with sent:false, not a crash', async () => {
  const { status, body } = await postOpsAlertTest({
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1',
    SMTP_USER: 'user',
    SMTP_PASS: 'pass',
    SMTP_FROM: 'Transitly <noreply@transitly.eu>'
  });
  assert.equal(status, 502);
  assert.equal(body.sent, false);
  assert.equal(typeof body.error, 'string');
});
