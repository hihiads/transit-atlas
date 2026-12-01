import assert from 'node:assert/strict';
import test from 'node:test';
import { simplifyShape } from './simplifyShape.js';

const METERS = 111320;
// točka na udaljenosti (sjever, istok) metara od ishodišta u Zagrebu
const at = (north, east) => [45.8 + north / METERS, 15.98 + east / (METERS * Math.cos((45.8 * Math.PI) / 180))];

function distanceToPolyline(point, line) {
  const k = Math.cos((45.8 * Math.PI) / 180);
  const p = [point[1] * k * METERS, point[0] * METERS];
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = [line[i - 1][1] * k * METERS, line[i - 1][0] * METERS], b = [line[i][1] * k * METERS, line[i][0] * METERS];
    const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
  }
  return best;
}

test('removes points on a straight line but keeps the ends', () => {
  const line = Array.from({ length: 50 }, (_, i) => at(0, i * 5));
  const result = simplifyShape(line);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], [Math.round(line[0][0] * 1e5) / 1e5, Math.round(line[0][1] * 1e5) / 1e5]);
});

test('keeps corners', () => {
  const line = [at(0, 0), at(0, 50), at(0, 100), at(50, 100), at(100, 100)];
  const result = simplifyShape(line);
  assert.equal(result.length, 3);
});

test('no original point is further from the result than the tolerance (plus rounding)', () => {
  // krivulja s malim šumom
  const line = Array.from({ length: 200 }, (_, i) => at(i * 3, 40 * Math.sin(i / 15) + (i % 7) * 0.4));
  const result = simplifyShape(line, { toleranceMeters: 4 });
  assert.ok(result.length < line.length / 3, `${result.length} of ${line.length}`);
  for (const point of line) assert.ok(distanceToPolyline(point, result) <= 4 + 1.5, 'within tolerance');
});

test('drops repeated points, rounds to 5 decimals, and handles short or looped input', () => {
  assert.deepEqual(simplifyShape([[45.8000001, 15.9], [45.8000002, 15.9], [45.81, 15.91]]), [[45.8, 15.9], [45.81, 15.91]]);
  assert.deepEqual(simplifyShape([]), []);
  assert.deepEqual(simplifyShape([[45.8, 15.9]]), [[45.8, 15.9]]);
  // petlja (početak = kraj) mora zadržati oblik
  const loop = [at(0, 0), at(0, 100), at(100, 100), at(100, 0), at(0, 0)];
  assert.equal(simplifyShape(loop).length, 5);
});
