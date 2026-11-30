import L from 'leaflet';

// Vozilo se u feedu pomakne otprilike svakih 10 s; klizimo do nove pozicije malo kraće od toga
export const MOTION_MS = 9000;
const FRAME_MS = 40;
// Veći skokovi (npr. vozilo je dugo bilo nevidljivo) ne animiraju se nego se marker odmah premjesti
const SNAP_METERS = 1200;

interface Motion { from: L.LatLng; to: L.LatLng; start: number; duration: number; }

const motions = new Map<L.Marker, Motion>();
let frame = 0;
let lastFrame = 0;

function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function tick(now: number) {
  frame = 0;
  if (now - lastFrame >= FRAME_MS) {
    lastFrame = now;
    for (const [marker, motion] of motions) {
      const progress = Math.min(1, (now - motion.start) / motion.duration);
      marker.setLatLng([
        motion.from.lat + (motion.to.lat - motion.from.lat) * progress,
        motion.from.lng + (motion.to.lng - motion.from.lng) * progress,
      ]);
      if (progress >= 1) motions.delete(marker);
    }
  }
  if (motions.size) frame = requestAnimationFrame(tick);
}

/** Glatko pomiče marker od trenutne pozicije (i usred prethodnog pomaka) do `to`. */
export function moveMarker(marker: L.Marker, to: L.LatLng, duration = MOTION_MS) {
  const from = marker.getLatLng();
  const distance = from.distanceTo(to);
  if (distance < 0.5) { motions.delete(marker); return; }
  if (distance > SNAP_METERS || prefersReducedMotion() || document.hidden) {
    motions.delete(marker);
    marker.setLatLng(to);
    return;
  }
  motions.set(marker, { from, to, start: performance.now(), duration });
  if (!frame) frame = requestAnimationFrame(tick);
}

export function stopMarker(marker: L.Marker) {
  motions.delete(marker);
}
