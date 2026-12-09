// A bus on the live map moves along its street, not through the block.
// Runs the app in Chromium with the API mocked. Skipped unless E2E_BASE_URL points at a running app
// and the playwright package is installed, e.g.:
//   npx vite --port 3000 &   E2E_BASE_URL=http://127.0.0.1:3000 node --test e2e/bus-route.e2e.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const baseUrl = process.env.E2E_BASE_URL;
let chromium = null;
try { ({ chromium } = await import('playwright')); } catch { /* not installed: skip */ }
const skip = !baseUrl ? 'set E2E_BASE_URL to a running app' : !chromium && 'playwright is not installed';

// Block corner: south edge (lat 45.8), then east edge (lon 15.902) going north
const street = [[45.8, 15.9], [45.8, 15.902], [45.8015, 15.902], [45.8015, 15.9]];
const from = { lat: 45.8, lon: 15.9015 };   // on the south edge
const to = { lat: 45.80075, lon: 15.902 };  // on the east edge: the bus turns the corner
// Three parked buses at known positions, used to map lat/lon to screen pixels
const calibration = [
  { line: 'C1', lat: 45.7990, lon: 15.8985 },
  { line: 'C2', lat: 45.8020, lon: 15.8985 },
  { line: 'C3', lat: 45.8020, lon: 15.9045 },
];
const SWITCH_AFTER_MS = 6000;   // the bus jumps from `from` to `to` on the second vehicle poll (10 s)
const RUN_MS = 26000;
const TOLERANCE_PX = 4;

const vehicle = (id, line, lat, lon, extra = {}) => ({
  id, type: 'bus', line, direction: 'test', lat, lon, lastUpdate: Date.now(), source: 'realtime', ...extra,
});

function vehicleResponse(busAt) {
  return {
    status: 'live',
    lastUpdate: Date.now(),
    source: 'test',
    vehicles: [
      vehicle('bus-1', '1', busAt.lat, busAt.lon, { shapeId: 'S1', routeId: 'R1' }),
      ...calibration.map(point => vehicle(`cal-${point.line}`, point.line, point.lat, point.lon)),
    ],
  };
}

// Screen position of any lat/lon from calibration points (x and y fitted separately)
function projector(calibrationScreen) {
  const fitX = fitSystem(calibrationScreen, 'x');
  const fitY = fitSystem(calibrationScreen, 'y');
  return ({ lat, lon }) => ({ x: fitX({ lat, lon }), y: fitY({ lat, lon }) });
}

function fitSystem(points, axis) {
  const m = points.map(p => [1, p.lon, p.lat]);
  const det = a => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  const v = points.map(p => p[axis]);
  const coefficients = [0, 1, 2].map(col => det(m.map((row, i) => row.map((x, j) => (j === col ? v[i] : x)))) / d);
  return ({ lat, lon }) => coefficients[0] + coefficients[1] * lon + coefficients[2] * lat;
}

function distanceToPolyline(point, polyline) {
  let best = Infinity;
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1], b = polyline[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const f = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
    best = Math.min(best, Math.hypot(point.x - (a.x + dx * f), point.y - (a.y + dy * f)));
  }
  return best;
}

// Screen centres of every vehicle marker on the map, by line label
async function readMarkers(page) {
  return page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('.vehicle-marker')).map(element => {
    const label = element.querySelector('.vehicle-marker-line')?.textContent?.trim();
    const box = (element.querySelector('.vm') ?? element).getBoundingClientRect();
    return [label, { x: box.left + box.width / 2, y: box.top + box.height / 2 }];
  }).filter(([label]) => label)));
}

async function runScenario({ street, from, to, switchAfterMs = SWITCH_AFTER_MS, runMs = RUN_MS, shapesUnavailableFor = 0, zoom = 17, endsOnRoute = true }) {
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
    const switchAt = Date.now() + switchAfterMs;
    const shapesAvailableAt = Date.now() + shapesUnavailableFor;
    let shapeRequests = 0;
    const json = body => ({ contentType: 'application/json', body: JSON.stringify(body) });
    await page.route(/\/api\//, route => {
      const url = route.request().url();
      if (/\/cities/.test(url)) return route.fulfill(json([{ id: 'zagreb', name: 'Zagreb', operator: 'ZET', center: [45.80075, 15.9010], zoom, status: 'active', hasRealtime: true, supportedTypes: ['bus', 'tram'] }]));
      if (/\/vehicles\/zagreb/.test(url)) return route.fulfill(json(vehicleResponse(Date.now() < switchAt ? from : to)));
      if (/\/shapes\/zagreb/.test(url)) {
        shapeRequests++;
        // Server koji se upravo pokrenuo još nema vozni red
        if (Date.now() < shapesAvailableAt) return route.fulfill(json({ shapes: [], status: 'unavailable' }));
        return route.fulfill(json({ shapes: [{ id: 'S1', routeId: 'R1', color: '#00aa55', coordinates: street }], status: 'loaded' }));
      }
      if (/\/routes\/zagreb/.test(url)) return route.fulfill(json({ routes: [{ id: 'R1', shortName: '1', longName: 'Test', type: 'bus' }], status: 'loaded' }));
      if (/\/stops\/zagreb/.test(url)) return route.fulfill(json({ stops: [], status: 'loaded' }));
      if (/\/auth\/status/.test(url)) return route.fulfill(json({ loginEnabled: false, registrationEnabled: false, authenticationActive: false }));
      if (/\/transit-status/.test(url)) return route.fulfill(json({ siteClosed: false, message: '', services: {} }));
      return route.fulfill({ status: 404, ...json({}) });
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('.vehicle-marker').length >= 4, null, { timeout: 20000 });

    const samples = [];
    const started = Date.now();
    while (Date.now() - started < runMs) {
      const markers = await readMarkers(page);
      if (markers['1'] && markers.C1 && markers.C2 && markers.C3) {
        const project = projector(calibration.map(point => ({ ...point, ...markers[point.line] })));
        samples.push({ t: Date.now() - started, bus: markers['1'], project });
      }
      await page.waitForTimeout(150);
    }

    assert.ok(samples.length > 50, `enough samples while the map was live (${samples.length})`);
    const streetAt = project => street.map(([lat, lon]) => project({ lat, lon }));
    const fromAt = project => project(from);
    const toAt = project => project(to);

    // Every sample: the bus centre is on the street drawn from the same calibration
    let worst = 0;
    for (const sample of samples) {
      worst = Math.max(worst, distanceToPolyline(sample.bus, streetAt(sample.project)));
    }
    if (endsOnRoute) assert.ok(worst <= TOLERANCE_PX, `bus stayed on the street, worst ${worst.toFixed(1)} px`);

    // The bus really moved: it started on the south edge and ended on the east edge
    const last = samples[samples.length - 1];
    const distanceTo = (point, target) => Math.hypot(point.x - target.x, point.y - target.y);
    assert.ok(distanceTo(last.bus, toAt(last.project)) <= TOLERANCE_PX, 'bus reached the corner-side end point');
    const midway = samples.filter(sample => distanceTo(sample.bus, fromAt(sample.project)) > 10 && distanceTo(sample.bus, toAt(sample.project)) > 10);
    assert.ok(midway.length >= 5, `bus was seen between the two positions (${midway.length} samples)`);
    return { shapeRequests, samples };
  } finally {
    await browser.close();
  }
}

test('a bus turning a corner on the live map stays on the street', { skip }, async () => {
  await runScenario({ street, from, to });
});

test('route shapes are fetched again after a server restart answered unavailable', { skip }, async () => {
  // Trase stižu tek nakon ~12 s (ponovni pokušaj svakih 10 s), autobus skoči kasnije
  const { shapeRequests } = await runScenario({ street, from, to, shapesUnavailableFor: 4000, switchAfterMs: 18000, runMs: 36000 });
  assert.ok(shapeRequests >= 2, `shapes requested again (${shapeRequests} requests)`);
});

test('on a two-way street a GPS fix nearer the opposite lane still moves along the bus lane', { skip }, async () => {
  // Istok po lat 45.8 s jednim vrhom, okretište, pa natrag zapadno 11 m sjevernije
  const twoWay = [[45.8, 15.9], [45.8, 15.9012], [45.8, 15.903], [45.8001, 15.903], [45.8001, 15.9]];
  const { samples } = await runScenario({ street: twoWay, from: { lat: 45.8, lon: 15.9005 }, to: { lat: 45.80008, lon: 15.9020 }, zoom: 18, endsOnRoute: false });
  // GPS točka je izvan traka, pa autobus nakon zadnjeg vrha ide dijagonalno do nje; provjerava se dio prije vrha.
  // Do vrha na 15.9012 autobus ide po svom traku (lat 45.8). Ravna linija prema GPS točki bila bi ~3 m (~7 px) sjevernije.
  let worst = 0;
  for (const { bus, project } of samples) {
    const vertex = project({ lat: 45.8, lon: 15.9012 });
    if (bus.x >= vertex.x - 2) continue;
    const lane = [project({ lat: 45.8, lon: 15.9 }), vertex];
    worst = Math.max(worst, distanceToPolyline(bus, lane));
  }
  assert.ok(worst <= TOLERANCE_PX, `bus kept to its own lane before the vertex, worst ${worst.toFixed(1)} px`);
  // Nikad ne obilazi okretište na 15.903
  const turnaround = samples.filter(({ bus, project }) => bus.x > project({ lat: 45.8, lon: 15.9025 }).x);
  assert.equal(turnaround.length, 0, 'bus did not drive round the turnaround');
});
