import { Vehicle } from '../types';

// Vozilo se mora pomaknuti barem toliko metara da njegov smjer smatramo pouzdanim (GPS šum)
const MIN_MOVE_METERS = 15;
const FORGET_AFTER_MS = 10 * 60 * 1000;
const EARTH_RADIUS = 6371000;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const normalize = (deg: number) => ((deg % 360) + 360) % 360;

export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1) * Math.cos(toRad((lat1 + lat2) / 2));
  return Math.hypot(dLat, dLon) * EARTH_RADIUS;
}

/** Početni smjer od točke 1 prema točki 2 (0 = sjever, 90 = istok) */
export function bearingBetween(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return normalize((Math.atan2(y, x) * 180) / Math.PI);
}

interface Track { lat: number; lon: number; bearing: number | null; seenAt: number; }

/**
 * Pamti zadnji poznati smjer svakog vozila. Ako feed šalje bearing, koristi njega;
 * inače smjer računa iz pomaka između dva osvježavanja, a dok vozilo stoji zadržava stari smjer.
 */
export class HeadingTracker {
  private tracks = new Map<string, Track>();

  update(vehicles: Vehicle[], now = Date.now()) {
    for (const vehicle of vehicles) {
      const track = this.tracks.get(vehicle.id);
      const feedBearing = typeof vehicle.bearing === 'number' && Number.isFinite(vehicle.bearing) ? normalize(vehicle.bearing) : null;
      if (!track) {
        this.tracks.set(vehicle.id, { lat: vehicle.lat, lon: vehicle.lon, bearing: feedBearing, seenAt: now });
        continue;
      }
      track.seenAt = now;
      if (feedBearing !== null) {
        track.bearing = feedBearing;
        track.lat = vehicle.lat;
        track.lon = vehicle.lon;
      } else if (distanceMeters(track.lat, track.lon, vehicle.lat, vehicle.lon) >= MIN_MOVE_METERS) {
        track.bearing = bearingBetween(track.lat, track.lon, vehicle.lat, vehicle.lon);
        track.lat = vehicle.lat;
        track.lon = vehicle.lon;
      }
    }
    for (const [id, track] of this.tracks) if (now - track.seenAt > FORGET_AFTER_MS) this.tracks.delete(id);
  }

  get(id: string) {
    return this.tracks.get(id)?.bearing ?? null;
  }
}

/**
 * Slike vozila su bokocrt. Vozilo zato nikad ne okrećemo naopako: za smjerove prema zapadu
 * sliku zrcalimo, a rotacijom je nagnemo prema stvarnom smjeru (sjever = vozilo gleda prema gore).
 */
export function vehicleImagePose(bearing: number | null, step = 15) {
  if (bearing === null) return { flip: false, rotation: 0 };
  let angle = normalize(bearing - 90);
  if (angle > 180) angle -= 360;
  let flip = false;
  if (Math.abs(angle) > 90) {
    flip = true;
    angle = angle > 0 ? angle - 180 : angle + 180;
  }
  return { flip, rotation: Math.round(angle / step) * step };
}
