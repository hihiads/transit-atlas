import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import express from 'express';
import { sendStaticJson, STATIC_CACHE_CONTROL } from './staticJson.js';

const payload = { shapes: [{ id: 'a', coordinates: [[45.8, 15.9], [45.9, 16.0]] }], status: 'loaded' };

async function withServer(run) {
  const app = express();
  app.get('/static', (req, res) => sendStaticJson(req, res, payload));
  const server = app.listen(0);
  try { await run(`http://127.0.0.1:${server.address().port}/static`); } finally { server.close(); }
}

// fetch() sam raspakira gzip, pa za provjeru zaglavlja koristimo node:http
import http from 'node:http';
function request(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

test('serves gzipped JSON with ETag and cache headers', async () => {
  await withServer(async url => {
    const res = await request(url, { 'Accept-Encoding': 'gzip' });
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-encoding'], 'gzip');
    assert.equal(res.headers['cache-control'], STATIC_CACHE_CONTROL);
    assert.match(res.headers['content-type'], /application\/json/);
    assert.match(res.headers.vary, /Accept-Encoding/);
    assert.deepEqual(JSON.parse(gunzipSync(res.body)), payload);
  });
});

test('serves plain JSON to clients that do not accept gzip', async () => {
  await withServer(async url => {
    const res = await request(url, { 'Accept-Encoding': 'identity' });
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-encoding'], undefined);
    assert.deepEqual(JSON.parse(res.body.toString()), payload);
  });
});

test('answers 304 without a body when the ETag matches (also weak ETags from a CDN)', async () => {
  await withServer(async url => {
    const first = await request(url, { 'Accept-Encoding': 'gzip' });
    const etag = first.headers.etag;
    for (const sent of [etag, `W/${etag}`, `"other", ${etag}`, '*']) {
      const res = await request(url, { 'Accept-Encoding': 'gzip', 'If-None-Match': sent });
      assert.equal(res.status, 304, sent);
      assert.equal(res.body.length, 0);
      assert.equal(res.headers.etag, etag);
    }
    const stale = await request(url, { 'If-None-Match': '"old"', 'Accept-Encoding': 'gzip' });
    assert.equal(stale.status, 200);
  });
});

test('the ETag changes when the data changes', async () => {
  const other = { ...payload, status: 'changed' };
  const app = express();
  app.get('/a', (req, res) => sendStaticJson(req, res, payload));
  app.get('/b', (req, res) => sendStaticJson(req, res, other));
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const a = await request(`${base}/a`);
    const b = await request(`${base}/b`);
    assert.notEqual(a.headers.etag, b.headers.etag);
  } finally { server.close(); }
});
