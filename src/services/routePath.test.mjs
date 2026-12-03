import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(name) {
  const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  runInNewContext(script, { exports, Number, Math, require: () => ({}) });
  return exports;
}
const { pathAlongShape, pointAlong } = load('routePath');

// Route turns a corner: east along lat 45.8 to lon 15.91, then north to lat 45.81
const corner = [[45.8, 15.9], [45.8, 15.91], [45.81, 15.91]];

test('a bus between two points on different legs follows the corner instead of cutting the building block', () => {
  const from = { lat: 45.8, lon: 15.9005 };
  const to = { lat: 45.8025, lon: 15.91 };
  const path = pathAlongShape(corner, from, to);
  assert.ok(path, 'vehicle is on the route');
  assert.deepEqual(path[0], from);
  assert.deepEqual(path[path.length - 1], to);
  // The corner vertex must be part of the path, so the bus turns there
  assert.ok(path.some(point => point.lat === 45.8 && point.lon === 15.91), 'corner vertex is on the path');
  // Distance along the route is longer than the straight chord, which is the cut-through we avoid
  const length = points => points.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.lat - points[i].lat, point.lon - points[i].lon), 0);
  assert.ok(length(path) > Math.hypot(to.lat - from.lat, to.lon - from.lon) * 1.05);
});

test('moving backwards along the route keeps the vertices in driving direction', () => {
  const straightWithMiddle = [[45.8, 15.9], [45.8, 15.91], [45.8, 15.92]];
  const path = pathAlongShape(straightWithMiddle, { lat: 45.8, lon: 15.915 }, { lat: 45.8, lon: 15.905 });
  assert.ok(path);
  assert.ok(path.some(point => point.lon === 15.91), 'middle vertex is crossed');
  const lons = path.map(point => point.lon);
  assert.ok(lons.every((lon, i) => i === 0 || lon < lons[i - 1]), 'lon decreases from start to end');
});

test('a vehicle far from the route is not snapped to it', () => {
  const from = { lat: 45.8 + 0.001, lon: 15.905 }; // about 111 m north of the route
  const to = { lat: 45.8 + 0.001, lon: 15.906 };
  assert.equal(pathAlongShape(corner, from, to), null);
});

test('a jump that is much longer along the route than in a straight line is rejected', () => {
  // Loop: start -> east -> north -> west -> back to start. Near the start, the vehicle appears
  // on the last leg, which is almost the whole loop away along the route.
  const loop = [[45.8, 15.9], [45.8, 15.92], [45.81, 15.92], [45.81, 15.9], [45.8, 15.9]];
  assert.equal(pathAlongShape(loop, { lat: 45.8, lon: 15.9001 }, { lat: 45.8001, lon: 15.9 }), null);
});

test('pointAlong moves by length, so the corner sits at the east leg share of the path length', () => {
  const path = [{ lat: 45.8, lon: 15.9 }, { lat: 45.8, lon: 15.91 }, { lat: 45.81, lon: 15.91 }];
  // East leg is 0.01 deg of longitude at lat 45.8, north leg is 0.01 deg of latitude
  const east = 0.01 * Math.cos((45.8 * Math.PI) / 180) * 111320;
  const north = 0.01 * 111320;
  const corner = pointAlong(path, east / (east + north));
  assert.ok(Math.abs(corner.lat - 45.8) < 1e-9 && Math.abs(corner.lon - 15.91) < 1e-9, 'corner at the east share');
  assert.deepEqual(pointAlong(path, 0), path[0]);
  assert.deepEqual(pointAlong(path, 1), path[2]);
});

test('a two-point path is a straight line, the old behaviour', () => {
  const path = [{ lat: 45.8, lon: 15.9 }, { lat: 45.8, lon: 15.92 }];
  const middle = pointAlong(path, 0.25);
  assert.ok(Math.abs(middle.lon - 15.905) < 1e-9);
});

test('a shape with fewer than two points gives no path, so the bus moves straight', () => {
  const from = { lat: 45.8, lon: 15.9 };
  const to = { lat: 45.8, lon: 15.91 };
  assert.equal(pathAlongShape([], from, to), null);
  assert.equal(pathAlongShape([[45.8, 15.9]], from, to), null);
});

test('duplicate consecutive shape points (zero-length segments) give finite positions, not NaN', () => {
  const shape = [[45.8, 15.9], [45.8, 15.9], [45.8, 15.91]];
  const path = pathAlongShape(shape, { lat: 45.8, lon: 15.902 }, { lat: 45.8, lon: 15.905 });
  assert.ok(path);
  for (const point of path) {
    assert.ok(Number.isFinite(point.lat) && Number.isFinite(point.lon), 'finite lat and lon');
  }
  const middle = pointAlong(path, 0.5);
  assert.ok(Number.isFinite(middle.lat) && Number.isFinite(middle.lon), 'pointAlong finite on the path');
});

test('a path with zero total length (same point twice) returns that point for any fraction', () => {
  const point = { lat: 45.8, lon: 15.9 };
  assert.deepEqual(pointAlong([point, { ...point }], 0.5), point);
  assert.deepEqual(pointAlong([point, { ...point }], 1), point);
});

test('a vehicle that has not moved gets a two-point path at its position', () => {
  const still = { lat: 45.8, lon: 15.905 };
  const path = pathAlongShape(corner, still, { ...still });
  assert.ok(path);
  assert.equal(path.length, 2);
  assert.deepEqual(path[0], still);
  assert.deepEqual(path[1], still);
});
