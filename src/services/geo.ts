const EARTH_RADIUS_METERS = 6371000;
const WALKING_METERS_PER_MINUTE = 80;

const toRad = (degrees: number) => (degrees * Math.PI) / 180;

/** Udaljenost zračnom linijom u metrima (haversine). */
export function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Okvirno vrijeme hoda (4,8 km/h), najmanje jedna minuta. */
export function walkingMinutes(meters: number) {
  return Math.max(1, Math.round(meters / WALKING_METERS_PER_MINUTE));
}
