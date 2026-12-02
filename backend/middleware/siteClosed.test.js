import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import express from 'express';
import { createSiteClosedGate } from './siteClosed.js';

const siteHost = 'transitly.example.test';
const adminHost = 'admin.example.test';

async function startApp(state) {
  const app = express();
  app.use(createSiteClosedGate({ readSettings: async () => ({ siteClosed: state.closed }), adminHost }));
  app.use((req, res) => res.send('app'));
  const server = await new Promise(resolve => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
  });
  return { server, port: server.address().port };
}

function get(port, path, { host = siteHost, accept = 'text/html' } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method: 'GET', headers: { host, accept } }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] ?? '', body, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('otvorena stranica prolazi bez promjene', async () => {
  const state = { closed: false };
  const { server, port } = await startApp(state);
  try {
    const res = await get(port, '/api/cities', { accept: 'application/json' });
    assert.equal(res.status, 200);
    assert.equal(res.body, 'app');
  } finally {
    server.close();
  }
});

test('zatvorena stranica: API vraća 503 s oznakom siteClosed', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    const res = await get(port, '/api/cities', { accept: 'application/json' });
    assert.equal(res.status, 503);
    assert.equal(JSON.parse(res.body).siteClosed, true);
    assert.equal(res.headers['retry-after'], '300');
  } finally {
    server.close();
  }
});

test('zatvorena stranica: HŽPP API također je zatvoren', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    const res = await get(port, '/hzpp-api/stations', { accept: 'application/json' });
    assert.equal(res.status, 503);
  } finally {
    server.close();
  }
});

test('zatvorena stranica: navigacija dobiva ekran radova', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    const res = await get(port, '/', { accept: 'text/html,application/xhtml+xml' });
    assert.equal(res.status, 503);
    assert.match(res.type, /text\/html/);
    assert.match(res.body, /Radovi u tijeku/);
    assert.equal(res.headers['cache-control'], 'no-store');
  } finally {
    server.close();
  }
});

test('zatvorena stranica: HŽPP stranica također dobiva ekran radova', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    const res = await get(port, '/hzpp/', { accept: 'text/html' });
    assert.equal(res.status, 503);
    assert.match(res.body, /Radovi u tijeku/);
  } finally {
    server.close();
  }
});

test('zatvorena stranica: CSS i JS ekrana radova ostaju dostupni', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    const css = await get(port, '/maintenance.css', { accept: 'text/css' });
    assert.equal(css.status, 200);
    assert.match(css.type, /text\/css/);
    const js = await get(port, '/maintenance.js', { accept: '*/*' });
    assert.equal(js.status, 200);
  } finally {
    server.close();
  }
});

test('zatvorena stranica: statusne i health rute ostaju otvorene', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    for (const path of ['/api/health', '/api/system/status', '/api/transit-status']) {
      const res = await get(port, path, { accept: 'application/json' });
      assert.equal(res.status, 200, path);
      assert.equal(res.body, 'app', path);
    }
  } finally {
    server.close();
  }
});

test('zatvorena stranica: admin API i admin host ostaju dostupni', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    const api = await get(port, '/api/admin/settings', { accept: 'application/json' });
    assert.equal(api.status, 200);
    const host = await get(port, '/', { host: adminHost, accept: 'text/html' });
    assert.equal(host.status, 200);
    assert.equal(host.body, 'app');
  } finally {
    server.close();
  }
});

test('ponovno otvaranje vraća normalan rad bez ponovnog pokretanja', async () => {
  const state = { closed: true };
  const { server, port } = await startApp(state);
  try {
    assert.equal((await get(port, '/api/cities', { accept: 'application/json' })).status, 503);
    state.closed = false;
    const res = await get(port, '/api/cities', { accept: 'application/json' });
    assert.equal(res.status, 200);
  } finally {
    server.close();
  }
});
