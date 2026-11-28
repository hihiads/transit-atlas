import { dashboardCollection } from './dashboard.js';

const zagrebDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zagreb', dateStyle: 'short' });
const dayMs = 86_400_000;
const retentionDays = 7;
const storedDays = new Map();
let expiryIndex;

export function historyDates(now = Date.now()) {
  const today = zagrebDay.format(now);
  const earliest = new Date(Date.parse(today) - (retentionDays - 1) * dayMs).toISOString().slice(0, 10);
  return { today, earliest };
}

export function dailySightings(vehicles, now) {
  const days = new Map();
  for (const { type, zetId, line, lastUpdate } of vehicles) {
    if ((type !== 'bus' && type !== 'tram') || !/^\d{1,8}$/.test(zetId ?? '') ||
        !/^[A-Za-z0-9-]{1,16}$/.test(line ?? '') || !Number.isFinite(lastUpdate) ||
        lastUpdate > now || now - lastUpdate > 600_000) continue;

    const day = zagrebDay.format(lastUpdate);
    let sightings = days.get(day);
    if (!sightings) days.set(day, sightings = new Map());
    const key = `${type}_${zetId}_${line}`;
    if (lastUpdate < (sightings.get(key) ?? Infinity)) sightings.set(key, lastUpdate);
  }
  return days;
}

export async function recordVehicleHistory(vehicles, now = Date.now()) {
  const days = dailySightings(vehicles, now);
  for (const day of storedDays.keys()) {
    if (day < zagrebDay.format(now - 600_000)) storedDays.delete(day);
  }
  for (const [day, sightings] of days) {
    const stored = storedDays.get(day) ?? new Map();
    const newSightings = [...sightings].filter(([key, seenAt]) => seenAt < (stored.get(key) ?? Infinity));
    if (!newSightings.length) continue;
    const history = await dashboardCollection('zet_vehicle_history');
    expiryIndex ??= history.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(error => {
      expiryIndex = undefined;
      throw error;
    });
    await expiryIndex;
    await history.updateOne({ _id: day }, {
      $setOnInsert: { expiresAt: new Date(Date.parse(day) + retentionDays * dayMs) },
      $min: Object.fromEntries(newSightings.map(([key, seenAt]) => [`sightings.${key}`, seenAt]))
    }, { upsert: true });
    for (const [key, seenAt] of newSightings) stored.set(key, seenAt);
    storedDays.set(day, stored);
  }
}

export async function readVehicleHistory(day) {
  const history = await dashboardCollection('zet_vehicle_history');
  const entry = await history.findOne({ _id: day, expiresAt: { $gt: new Date() } }, { maxTimeMS: 2000 });
  const vehicles = new Map();
  for (const [key, firstSeenAt] of Object.entries(entry?.sightings ?? {})) {
    const [type, zetId, line] = key.split('_');
    const id = `${type}_${zetId}`;
    let vehicle = vehicles.get(id);
    if (!vehicle) {
      vehicle = { type, zetId, firstSeenAt, lines: [] };
      vehicles.set(id, vehicle);
    }
    vehicle.firstSeenAt = Math.min(vehicle.firstSeenAt, firstSeenAt);
    vehicle.lines.push({ line, firstSeenAt });
  }
  for (const vehicle of vehicles.values()) vehicle.lines.sort((a, b) => a.firstSeenAt - b.firstSeenAt);
  return [...vehicles.values()].sort((a, b) => a.firstSeenAt - b.firstSeenAt || Number(a.zetId) - Number(b.zetId));
}
