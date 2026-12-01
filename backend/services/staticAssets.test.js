import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import express from 'express';
import { staticCacheControl, staticOptions } from './staticAssets.js';

test('hashed assets are immutable for a year, images for a week, HTML and the worker are not cached long', () => {
  assert.equal(staticCacheControl('/app/dist/assets/index-AbC123.js'), 'public, max-age=31536000, immutable');
  assert.equal(staticCacheControl('/app/dist/hzpp/assets/index-x.css'), 'public, max-age=31536000, immutable');
  assert.equal(staticCacheControl('C:\\app\\dist\\assets\\a.js'), 'public, max-age=31536000, immutable');
  assert.equal(staticCacheControl('/app/dist/vehicle-icons/zet-tram.webp'), 'public, max-age=604800');
  assert.equal(staticCacheControl('/app/dist/vehicle-photos/man.webp'), 'public, max-age=604800');
  assert.equal(staticCacheControl('/app/dist/icons/icon-192.png'), 'public, max-age=604800');
  for (const path of ['/app/dist/index.html', '/app/dist/sw.js', '/app/dist/manifest.webmanifest', '/app/dist/early.js', '/app/dist/favicon.png', '/app/dist/robots.txt']) {
    assert.equal(staticCacheControl(path), undefined, path);
  }
});

test('express serves the headers for real files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'static-'));
  try {
    await mkdir(join(dir, 'assets')); await mkdir(join(dir, 'vehicle-icons'));
    await writeFile(join(dir, 'assets', 'index-abc.js'), 'x'); await writeFile(join(dir, 'index.html'), '<p>x</p>'); await writeFile(join(dir, 'vehicle-icons', 'a.webp'), 'x');
    const app = express(); app.use(express.static(dir, staticOptions));
    const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const get = async path => (await fetch(base + path)).headers.get('cache-control');
      assert.equal(await get('/assets/index-abc.js'), 'public, max-age=31536000, immutable');
      assert.equal(await get('/vehicle-icons/a.webp'), 'public, max-age=604800');
      assert.equal(await get('/index.html'), 'public, max-age=0');
    } finally { server.close(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
