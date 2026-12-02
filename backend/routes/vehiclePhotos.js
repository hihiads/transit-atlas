import express from 'express';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdtemp, rm, rmdir, statfs, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { asyncRoute } from '../middleware/security.js';
import { auditDashboard, cleanText, dashboardCollection } from '../services/dashboard.js';

const maxBytes = 1_000_000_000;
const chunkBytes = 4 * 1024 * 1024;
const maxPixels = 50_000_000;
const expiryMs = 10 * 60_000;
const formats = new Set(['image/jpeg', 'image/png', 'image/webp']);
const zetId = /^\d{1,8}$/;
const uploads = new Map();
const collection = () => dashboardCollection('dashboard_vehicle_photos');

const startLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 6, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Previše pokušaja učitavanja. Pokušajte kasnije.' }
});
const parseChunk = express.raw({ type: 'application/octet-stream', limit: chunkBytes, inflate: false });

async function removeUpload(upload) {
  clearTimeout(upload.timer);
  try {
    if (upload.file) await rm(upload.file, { force: true });
    if (upload.directory) await rmdir(upload.directory);
  } catch (error) {
    console.error('[Vehicle photo cleanup]', error.code);
  } finally {
    uploads.delete(upload.token);
  }
}

function scheduleExpiry(upload) {
  clearTimeout(upload.timer);
  upload.timer = setTimeout(() => {
    if (upload.busy) scheduleExpiry(upload);
    else {
      upload.busy = true;
      void removeUpload(upload);
    }
  }, expiryMs);
  upload.timer.unref();
}

function ownedUpload(req, res, next) {
  const upload = uploads.get(req.params.token);
  if (!upload || upload.owner !== req.adminSessionKey) return res.sendStatus(404);
  if (upload.busy) return res.sendStatus(409);
  res.locals.upload = upload;
  next();
}

async function preparePhoto(file) {
  const image = sharp(file, { limitInputPixels: maxPixels, failOn: 'warning' }).timeout({ seconds: 45 });
  const { width, height, pages } = await image.metadata();
  if (!width || !height || width * height > maxPixels || (pages ?? 1) !== 1) return null;
  const data = await image.autoOrient().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 }).toBuffer();
  return data.length <= 2 * 1024 * 1024 ? data : null;
}

export const vehiclePhotoUploads = express.Router();

vehiclePhotoUploads.post('/', startLimiter, asyncRoute(async (req, res) => {
  const { id, bytes } = req.body ?? {};
  const model = cleanText(req.body?.model, 80);
  if (typeof id !== 'string' || !zetId.test(id) || !model || !Number.isSafeInteger(bytes) || bytes <= 0) {
    return res.status(400).json({ error: 'Unesite ZET ID, model i fotografiju.' });
  }
  if (bytes > maxBytes) return res.status(413).json({ error: 'Fotografija smije imati najviše 1 GB.' });
  if (!process.env.MONGODB_URI) return res.status(503).json({ error: 'Pohrana fotografija trenutačno nije dostupna.' });
  if (uploads.size) return res.status(429).json({ error: 'Učitavanje fotografije je u tijeku. Pokušajte kasnije.' });

  const upload = { token: randomUUID(), id, model, bytes, offset: 0, owner: req.adminSessionKey, busy: true };
  uploads.set(upload.token, upload);
  try {
    const photos = await collection();
    if (res.locals.adminRole === 'rare-vehicles' && await photos.findOne({ _id: id }, { projection: { _id: 1 } })) {
      await removeUpload(upload);
      return res.status(409).json({ error: 'Vozilo već ima učitanu fotografiju.' });
    }
    const space = await statfs(tmpdir());
    if (space.bavail * space.bsize < bytes + 128 * 1024 * 1024) {
      await removeUpload(upload);
      return res.status(507).json({ error: 'Nema dovoljno privremenog prostora za učitavanje.' });
    }
    upload.directory = await mkdtemp(join(tmpdir(), 'transitly-vehicle-photo-'));
    upload.file = join(upload.directory, 'source');
    await writeFile(upload.file, '', { flag: 'wx', mode: 0o600 });
    upload.busy = false;
    scheduleExpiry(upload);
    res.status(201).json({ token: upload.token, chunkBytes });
  } catch (error) {
    await removeUpload(upload);
    throw error;
  }
}));

vehiclePhotoUploads.put('/:token/:offset', ownedUpload, asyncRoute(async (req, res) => {
  const upload = res.locals.upload;
  if (String(upload.offset) !== req.params.offset) return res.sendStatus(409);
  const length = Math.min(chunkBytes, upload.bytes - upload.offset);
  const declaredLength = req.get('content-length');
  if (length <= 0 || !req.is('application/octet-stream') || (declaredLength && declaredLength !== String(length))) {
    return res.status(400).json({ error: 'Dio fotografije nije ispravno učitan.' });
  }
  upload.busy = true;
  try {
    await new Promise((resolve, reject) => parseChunk(req, res, error => error ? reject(error) : resolve()));
    if (!Buffer.isBuffer(req.body) || req.body.length !== length) {
      return res.status(400).json({ error: 'Dio fotografije nije ispravno učitan.' });
    }
    if (upload.offset === 0) {
      const type = await fileTypeFromBuffer(req.body).catch(() => null);
      if (!formats.has(type?.mime)) {
        await removeUpload(upload);
        return res.status(422).json({ error: 'Odaberite ispravnu JPG, PNG ili WebP fotografiju do 50 megapiksela.' });
      }
    }
    await appendFile(upload.file, req.body);
    upload.offset += length;
    res.sendStatus(204);
  } catch (error) {
    await removeUpload(upload);
    if (error.code === 'ENOSPC') return res.status(507).json({ error: 'Nema dovoljno privremenog prostora za učitavanje.' });
    throw error;
  } finally {
    upload.busy = false;
    if (uploads.has(upload.token)) scheduleExpiry(upload);
  }
}));

vehiclePhotoUploads.post('/:token/finish', ownedUpload, asyncRoute(async (_req, res) => {
  const upload = res.locals.upload;
  if (upload.offset !== upload.bytes) return res.sendStatus(409);
  upload.busy = true;
  try {
    const data = await preparePhoto(upload.file).catch(() => null);
    if (!data) return res.status(422).json({ error: 'Odaberite ispravnu JPG, PNG ili WebP fotografiju do 50 megapiksela.' });
    const photos = await collection();
    const entry = { _id: upload.id, model: upload.model, revision: randomUUID(), data };
    try {
      if (res.locals.adminRole === 'admin') await photos.replaceOne({ _id: entry._id }, entry, { upsert: true });
      else await photos.insertOne(entry);
    } catch (error) {
      if (error.code !== 11000) throw error;
      return res.status(409).json({ error: 'Vozilo već ima učitanu fotografiju.' });
    }
    await auditDashboard('vehicle.photo_publish', `${res.locals.adminRole}:${entry._id}`);
    res.sendStatus(201);
  } finally {
    await removeUpload(upload);
  }
}));

vehiclePhotoUploads.delete('/:token', ownedUpload, asyncRoute(async (_req, res) => {
  const upload = res.locals.upload;
  upload.busy = true;
  await removeUpload(upload);
  res.sendStatus(204);
}));

export const publicVehiclePhotos = express.Router();

publicVehiclePhotos.get('/:id', asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!process.env.MONGODB_URI || !zetId.test(req.params.id)) return res.sendStatus(404);
  const photo = await (await collection()).findOne({ _id: req.params.id }, { projection: { model: 1, revision: 1 } });
  if (!photo) return res.sendStatus(404);
  res.json({ model: photo.model, revision: photo.revision });
}));

publicVehiclePhotos.get('/:id/:revision.webp', asyncRoute(async (req, res) => {
  const { id, revision } = req.params;
  res.set('Cache-Control', 'no-store');
  if (!process.env.MONGODB_URI || !zetId.test(id) || !/^[a-f0-9-]{36}$/.test(revision)) return res.sendStatus(404);
  const photo = await (await collection()).findOne({ _id: id, revision }, { projection: { data: 1 }, promoteBuffers: true });
  if (!Buffer.isBuffer(photo?.data)) return res.sendStatus(404);
  res.set({ 'Cache-Control': 'public, max-age=300', 'Cross-Origin-Resource-Policy': 'cross-origin' })
    .type('image/webp').send(photo.data);
}));
