import L from 'leaflet';

// Vozilo se u feedu pomakne otprilike svakih 10 s; klizimo do nove pozicije malo kraće od toga
export const MOTION_MS = 9000;
// Veći skokovi (npr. vozilo je dugo bilo nevidljivo) ne animiraju se nego se marker odmah premjesti
const SNAP_METERS = 1200;

interface Motion { from: L.LatLng; to: L.LatLng; start: number; duration: number; }

const motions = new Map<L.Marker, Motion>();
let frame = 0;
let lastFrame = 0;
let paused = false;

function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function tick(now: number) {
  frame = 0;
  if (paused) return;
  // S puno vozila rjeđe osvježavamo poziciju da se ne guši slabiji procesor
  const interval = motions.size > 200 ? 66 : 40;
  if (now - lastFrame >= interval) {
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

/**
 * Tijekom zooma Leaflet sam pomiče markere, pa naša animacija stoji.
 * Napredak se računa po vremenu, pa se nakon zooma vozila nastavljaju s ispravnog mjesta.
 */
export function setMotionPaused(value: boolean) {
  paused = value;
  if (!value && motions.size && !frame) frame = requestAnimationFrame(tick);
}

/**
 * Glatko pomiče marker od trenutne pozicije (i usred prethodnog pomaka) do `to`.
 * Vozila izvan `visibleBounds` ne animiraju se, nego se odmah premjeste.
 */
export function moveMarker(marker: L.Marker, to: L.LatLng, visibleBounds?: L.LatLngBounds, duration = MOTION_MS) {
  const from = marker.getLatLng();
  const distance = from.distanceTo(to);
  if (distance < 0.5) { motions.delete(marker); return; }
  const offscreen = visibleBounds && !visibleBounds.contains(from) && !visibleBounds.contains(to);
  if (offscreen || distance > SNAP_METERS || prefersReducedMotion() || document.hidden) {
    motions.delete(marker);
    marker.setLatLng(to);
    return;
  }
  motions.set(marker, { from, to, start: performance.now(), duration });
  if (!frame && !paused) frame = requestAnimationFrame(tick);
}

export function stopMarker(marker: L.Marker) {
  motions.delete(marker);
}
