// Autofill of ZET buses from the autobusi.org fleet topic, end to end:
// forum HTML → parseBusFleet → /vehicle-lookup answer → lookupVehicle → pickVehicle → autofillFields.
//
//   node --test src/components/adminVehicleLookup.test.mjs                     offline, rows copied from the forum
//   LIVE_FORUM=1 NODE_USE_ENV_PROXY=1 node --test src/components/adminVehicleLookup.test.mjs   also fetches the live topic
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { busFleetSource, busLookupResult, parseBusFleet } from '../../backend/services/busRegistrations.js';

function load(path, modules = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  runInNewContext(script, { exports, Number, String, AbortController, window: globalThis, require: id => modules[id] });
  return exports;
}
const zetTramModel = load('../services/zetTramModel.ts');
// Just enough of React for useVehicleAutofill outside a component: state setters record what they were given.
const states = [];
const react = {
  useState: initial => { const state = { value: initial }; states.push(state); return [initial, value => { state.value = value; }]; },
  useRef: current => ({ current }),
  useEffect: () => {}
};
const { lookupVehicle, pickVehicle, autofillFields, useVehicleAutofill } = load('./adminVehicleLookup.ts', { react, '../services/zetTramModel': zetTramModel });
// Objects made inside the VM have another prototype, so compare plain copies.
const plain = value => JSON.parse(JSON.stringify(value));

// Rows as they stand in https://autobusi.org/forum/index.php?topic=3819.0 (2 Dec 2026), padding and entities included.
const post = (id, heading, rows) => `<div class="inner" data-msgid="${id}">${[heading, ...rows].join('<br>')}</div>`;
const snapshot = [
  post('29388', 'garažni broj -- tablica', [
    '101 -- ZG-8924-KK                              -- MAN Lion&#39;s City NL 323 - ex Dr. Richard Wien 1426 (ZF)'
  ]),
  post('29389', 'garažni broj -- tablica', [
    '382 -- ZG-3403-KL                                  -- MAN NL 323 LION&#39;S CITY - ex Will Zeil am Main HAS-HW 102, ex Dr. Richard Kärnten VI-946 EZ, ex Dr. Richard Wien nr1143 (ZF)',
    '482 -- ZG-6042-KA                                  -- MAN NL 323 LION&#39;S CITY - ex Österreichische Postbus 14103'
  ]),
  post('226485', 'garažni broj -- registracija', [
    '341 -- ZG-3852-JT -- MAN NL 313 LION&#39;S CITY'
  ])
].join('');

const expected = {
  482: { registrationNumber: 'ZG-6042-KA', depot: 'Dubrava', model: "MAN NL 323 LION'S CITY" },
  382: { registrationNumber: 'ZG-3403-KL', depot: 'Dubrava', model: "MAN NL 323 LION'S CITY" },
  341: { registrationNumber: 'ZG-3852-JT', depot: 'Velika Gorica', model: "MAN NL 313 LION'S CITY" }
};

/** The admin API, answered from a parsed fleet the way GET /api/admin/vehicle-lookup/:id answers. */
function adminApi(fleet) {
  return async path => {
    const id = /^\/vehicle-lookup\/(\d{1,8})$/.exec(path)?.[1];
    if (!id) throw new Error(`Unexpected request ${path}`);
    return { bus: busLookupResult(id, fleet.get(id) ?? null) };
  };
}

// The rare-vehicle form stores at most 80 characters per model and only HTTPS sources.
function assertSavable(fill) {
  assert.ok(fill.model.length > 0 && fill.model.length <= 80, `model "${fill.model}" fits the 80-character field`);
  assert.doesNotMatch(fill.model, /\bex\b/i, 'model carries no ownership history');
  assert.equal(new URL(fill.source).protocol, 'https:');
}

async function checkBus(fleet, id, { registrationNumber, depot, model }, exact = true) {
  const entry = fleet.get(String(id));
  assert.ok(entry, `bus ${id} is on the forum list`);
  assert.equal(entry.depot, depot);
  assert.equal(entry.model, model);
  if (exact) assert.equal(entry.registrationNumber, registrationNumber);
  else assert.match(entry.registrationNumber, /^ZG-\d{3,4}-[A-ZČĆĐŠŽ]{1,2}$/u);

  // A bare number is only ever a bus: trams are "10" + their number.
  const found = await lookupVehicle(adminApi(fleet), String(id));
  assert.equal(found.length, 1);
  const bus = found[0];
  assert.deepEqual(plain(bus), { type: 'bus', garageNumber: String(id), model, source: busFleetSource });
  assertSavable(bus);
  // It fills whichever type is selected, and in the photo form (no type).
  assert.equal(pickVehicle(found, 'tram'), bus);
  assert.equal(pickVehicle(found, 'bus'), bus);
  assert.equal(pickVehicle(found), bus);
  assert.deepEqual(plain(autofillFields(bus, { garageNumber: '', model: '', source: '' }, {})),
    { type: 'bus', garageNumber: String(id), model, source: busFleetSource });
}

const offline = parseBusFleet(snapshot);

test('482 is bus 482 (Dubrava); tram 482 is 10482 and gets no forum link', async () => {
  await checkBus(offline, 482, expected[482]);
  const tram = await lookupVehicle(adminApi(offline), '10482');
  assert.deepEqual(plain(tram), [{ type: 'tram', garageNumber: '482', model: 'Tatra T4YU', source: '' }]);
  // Switching the ID from bus 482 to tram 10482 clears the forum link the bus filled in.
  const busFill = { garageNumber: '482', model: "MAN NL 323 LION'S CITY", source: busFleetSource };
  assert.deepEqual(plain(autofillFields(tram[0], busFill, busFill)), { type: 'tram', garageNumber: '482', model: 'Tatra T4YU', source: '' });
  // A link typed by hand stays.
  assert.deepEqual(plain(autofillFields(tram[0], { ...busFill, source: 'https://example.org/tramvaj' }, busFill)),
    { type: 'tram', garageNumber: '482', model: 'Tatra T4YU' });
});

test('bus 382 (Dubrava) fills everywhere and drops its long "ex …" history from the model', async () => {
  await checkBus(offline, 382, expected[382]);
  // A model typed by hand is kept; garage number and source still fill.
  const bus = pickVehicle(await lookupVehicle(adminApi(offline), '382'), 'tram');
  assert.deepEqual(plain(autofillFields(bus, { garageNumber: '', model: 'Upisano ručno', source: '' }, {})),
    { type: 'bus', garageNumber: '382', source: busFleetSource });
});

test('341 is bus 341 (Velika Gorica); tram 341 is 10341', async () => {
  assert.deepEqual(plain(await lookupVehicle(adminApi(offline), '10341')), [{ type: 'tram', garageNumber: '341', model: 'Tatra KT4YU', source: '' }]);
  await checkBus(offline, 341, expected[341]);
  // Switching the ID from 482 to 341 replaces what autofill wrote for 482.
  const previous = { garageNumber: '482', model: "MAN NL 323 LION'S CITY", source: busFleetSource };
  const next = pickVehicle(await lookupVehicle(adminApi(offline), '341'), 'bus');
  assert.deepEqual(plain(autofillFields(next, previous, previous)),
    { type: 'bus', garageNumber: '341', model: "MAN NL 313 LION'S CITY", source: busFleetSource });
});

test('the live autobusi.org topic still parses and autofills buses 482, 382 and 341', { skip: !process.env.LIVE_FORUM && 'set LIVE_FORUM=1' }, async () => {
  const response = await fetch(busFleetSource, {
    headers: { 'User-Agent': 'Transitly/1.0 (+https://transitly.eu)', Accept: 'text/html' }, signal: AbortSignal.timeout(20_000)
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/html/);
  const live = parseBusFleet(await response.text());
  assert.ok(live, 'forum posts for Podsused, Dubrava and Velika Gorica still have their "garažni broj -- tablica" lists');
  assert.ok(live.size > 300, `fleet list has ${live.size} buses`);
  for (const entry of live.values()) {
    assert.ok(['Podsused', 'Dubrava', 'Velika Gorica', null].includes(entry.depot));
    if (entry.model) assert.ok(entry.model.length <= 80 && !/\s[-–—]\s*ex\b/i.test(entry.model), entry.model);
  }
  // Plates are checked by format only, so a re-registration on the forum does not fail the test.
  for (const [id, values] of Object.entries(expected)) await checkBus(live, id, values, false);
});

test('autofill says "not found" only when no tram or bus uses the ID', async () => {
  const fleet = parseBusFleet(snapshot);
  const filled = [];
  states.length = 0;
  const autofill = useVehicleAutofill(adminApi(fleet), found => pickVehicle(found), fill => filled.push(fill({})))[0];
  const notFound = states[0];
  const typed = async id => { autofill(id); await new Promise(resolve => setTimeout(resolve, 450)); };

  await typed('99999');
  assert.equal(notFound.value, true);
  assert.equal(filled.length, 0);
  await typed('482');
  assert.equal(notFound.value, false, 'bus from the fleet list');
  assert.equal(filled.at(-1).garageNumber, '482');
  await typed('10341');
  assert.equal(notFound.value, false, 'tram from the model ranges');
  await typed('99999');
  assert.equal(notFound.value, true);
  autofill('12a');
  assert.equal(notFound.value, false, 'an incomplete ID clears the message without looking it up');
});
