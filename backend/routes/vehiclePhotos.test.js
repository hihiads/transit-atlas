import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { publicVehiclePhotos, vehiclePhotoUploads } from './vehiclePhotos.js';

test('bounds and verifies photo uploads, publishes sanitized images and prevents contributor overwrites', async t => {
  process.env.MONGODB_URI = 'mongodb://127.0.0.1/fixture';
  const records = new Map();
  const collection = {
    findOne: async filter => {
      const row = records.get(filter._id);
      return row && (!filter.revision || row.revision === filter.revision) ? row : null;
    },
    insertOne: async row => {
      if (records.has(row._id)) throw Object.assign(new Error('Duplicate'), { code: 11000 });
      records.set(row._id, row);
    },
    replaceOne: async (filter, row) => records.set(filter._id, row)
  };
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, value: 1 });
  mongoose.connection.db = { collection: name => name === 'dashboard_audit' ? { insertOne: async () => {} } : collection };

  const app = express();
  app.use(express.json());
  app.use('/photos', publicVehiclePhotos);
  app.use('/uploads', (req, res, next) => {
    const owner = req.get('x-fixture-owner');
    if (!owner) return res.sendStatus(401);
    req.adminSessionKey = owner;
    res.locals.adminRole = owner === 'admin' ? 'admin' : 'rare-vehicles';
    next();
  }, vehiclePhotoUploads);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const send = (path, method, owner, body) => fetch(origin + path, {
    method,
    headers: {
      ...(owner && { 'x-fixture-owner': owner }),
      'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json'
    },
    body: Buffer.isBuffer(body) ? body : JSON.stringify(body)
  });
  const start = (owner, bytes, model = 'Test model') => send('/uploads', 'POST', owner, { id: '554', model, bytes });
  assert.equal((await start(null, 10)).status, 401);
  assert.equal((await start('contributor', 1_000_000_001)).status, 413);
  const biggest = await start('contributor', 1_000_000_000);
  assert.equal(biggest.status, 201);
  const { token: biggestToken } = await biggest.json();
  assert.equal((await send(`/uploads/${biggestToken}`, 'DELETE', 'contributor')).status, 204);

  const invalid = Buffer.from('not an image');
  const { token: invalidToken } = await (await start('contributor', invalid.length)).json();
  assert.equal((await send(`/uploads/${invalidToken}/0`, 'PUT', 'contributor', invalid)).status, 422);

  const original = await sharp({ create: { width: 25, height: 20, channels: 3, background: '#aabbcc' } })
    .withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const { token } = await (await start('contributor', original.length)).json();
  assert.equal((await send(`/uploads/${token}/finish`, 'POST', 'contributor')).status, 409);
  assert.equal((await send(`/uploads/${token}/0`, 'PUT', 'another-session', original)).status, 404);
  assert.equal((await send(`/uploads/${token}/1`, 'PUT', 'contributor', original)).status, 409);
  assert.equal((await send(`/uploads/${token}/0`, 'PUT', 'contributor', original)).status, 204);
  assert.equal((await send(`/uploads/${token}/finish`, 'POST', 'contributor')).status, 201);

  assert.equal((await fetch(`${origin}/photos/555`)).status, 404);
  const metadata = await (await fetch(`${origin}/photos/554`)).json();
  assert.equal(metadata.model, 'Test model');
  assert.equal(metadata.data, undefined);
  const response = await fetch(`${origin}/photos/554/${metadata.revision}.webp`);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  const photo = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.equal(photo.format, 'webp');
  assert.equal(photo.exif, undefined);
  assert.equal(photo.width, 20);
  assert.equal((await start('contributor', original.length)).status, 409);

  const replacement = await (await start('admin', original.length, 'Replacement')).json();
  await send(`/uploads/${replacement.token}/0`, 'PUT', 'admin', original);
  assert.equal((await send(`/uploads/${replacement.token}/finish`, 'POST', 'admin')).status, 201);
  assert.equal(records.get('554').model, 'Replacement');
  assert.equal((await fetch(`${origin}/photos/554/${metadata.revision}.webp`)).status, 404);
});
