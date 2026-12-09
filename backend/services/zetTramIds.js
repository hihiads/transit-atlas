import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';

/**
 * ZET IDs in the live feed: a tram is "10" + its garage number (10482 is tram 482, 102234 is tram 2234),
 * except TMK 2200 trams 22100–22140, which come without the prefix. Buses have 1–4 digit IDs.
 * Keep in step with src/services/zetTramModel.ts.
 */
export function isZetTramId(id) {
  return /^10\d{3,4}$/.test(id) || (/^221\d\d$/.test(id) && Number(id) <= 22140);
}

/** The ZET ID for a tram stored under its bare garage number (482 → 10482), or null when it cannot be one. */
export function zetTramIdFor(id) {
  if (isZetTramId(id)) return id;
  return /^\d{3,4}$/.test(id) ? `10${id}` : null;
}

// Another run (a second instance starting at the same time) may have inserted it first.
async function insertMissing(collection, doc) {
  try {
    await collection.insertOne(doc);
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

// Tram makers in the Zagreb fleet; a photo with one of these models under a bare number belongs to a tram.
const tramModel = /\b(?:tatra|tmk|crotram|kon[čc]ar|gt6m|adtranz|duewag)\b/i;

/**
 * Moves tram records stored under a bare garage number to their ZET ID ("482" → "10482"), so they match
 * the live tram and no longer collide with the bus of the same number. Rare-vehicle entries, their
 * followers and tram photos are moved; IDs already starting with 10, and 22100–22140, are left as they are.
 * Safe to run on every start: it only touches records that are still unprefixed, and it finishes a move
 * that an earlier run left half done.
 */
// A photo record holds `photos: [{ revision }]`, or one top-level `revision` if saved before several photos.
const revisions = doc => String(doc.photos?.map(photo => photo.revision) ?? doc.revision);

export async function migrateTramIds(db, log = console) {
  const moved = { rareVehicles: 0, follows: 0, photos: 0, skipped: [] };
  const rare = db.collection('dashboard_rare_vehicles');
  const photos = db.collection('dashboard_vehicle_photos');
  const users = db.collection('users');

  for (const entry of await rare.find({ type: 'tram' }).toArray()) {
    if (isZetTramId(entry._id)) continue;
    const target = zetTramIdFor(entry._id);
    if (!target) { moved.skipped.push(`rare ${entry._id}: not a tram garage number`); continue; }
    const existing = await rare.findOne({ _id: target });
    if (existing && (existing.type !== entry.type || existing.model !== entry.model)) {
      moved.skipped.push(`rare ${entry._id}: ${target} already holds another vehicle`);
      continue;
    }
    if (!existing) await insertMissing(rare, { ...entry, _id: target });
    await rare.deleteOne({ _id: entry._id });
    moved.rareVehicles++;

    for (const user of await users.find({ 'rareVehicleFollows.vehicleId': entry._id }, { projection: { rareVehicleFollows: 1 } }).toArray()) {
      const follows = [];
      for (const follow of user.rareVehicleFollows ?? []) {
        const vehicleId = follow.vehicleId === entry._id ? target : follow.vehicleId;
        if (!follows.some(item => item.vehicleId === vehicleId)) follows.push({ ...follow, vehicleId });
      }
      await users.updateOne({ _id: user._id }, { $set: { rareVehicleFollows: follows } });
      moved.follows++;
    }
  }

  for (const { _id, model } of await photos.find({}, { projection: { model: 1 } }).toArray()) {
    if (isZetTramId(_id) || !tramModel.test(model ?? '')) continue;
    const target = zetTramIdFor(_id);
    if (!target) continue;
    const existing = await photos.findOne({ _id: target }, { projection: { revision: 1, 'photos.revision': 1 } });
    const photo = await photos.findOne({ _id });
    if (!photo) continue;
    if (existing && revisions(existing) !== revisions(photo)) {
      moved.skipped.push(`photo ${_id}: ${target} already has another photo`);
      continue;
    }
    if (!existing) await insertMissing(photos, { ...photo, _id: target });
    await photos.deleteOne({ _id });
    moved.photos++;
  }

  if (moved.rareVehicles || moved.follows || moved.photos || moved.skipped.length) {
    log.info(`[Tram IDs] moved ${moved.rareVehicles} rare trams, ${moved.follows} followers, ${moved.photos} photos to 10-prefixed IDs`);
    for (const reason of moved.skipped) log.warn(`[Tram IDs] skipped ${reason}`);
  }
  return moved;
}

export async function migrateStoredTramIds() {
  await connectDatabase();
  return migrateTramIds(mongoose.connection.db);
}
