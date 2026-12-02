import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRareVehicle } from '../routes/dashboard.js';
import { isZetTramId, migrateTramIds, zetTramIdFor } from './zetTramIds.js';

test('tells tram ZET IDs (10 + garage number, or 22100–22140) from bus IDs', () => {
  for (const id of ['10482', '10315', '102234', '101005', '102430', '22100', '22140']) assert.ok(isZetTramId(id), id);
  for (const id of ['482', '382', '341', '102', '101', '2234', '1005', '22141', '11', '1048']) assert.ok(!isZetTramId(id), id);
  assert.equal(zetTramIdFor('482'), '10482');
  assert.equal(zetTramIdFor('2234'), '102234');
  assert.equal(zetTramIdFor('10482'), '10482');
  assert.equal(zetTramIdFor('22105'), '22105');
  assert.equal(zetTramIdFor('11'), null);
});

function save(type, id) {
  let status, body;
  const res = { status(code) { status = code; return this; }, json(value) { body = value; }, sendStatus(code) { status = code; } };
  const entry = readRareVehicle({ body: { type, model: 'Tatra T4YU', garageNumber: '', source: '' } }, res, id, true);
  return { entry, status, error: body?.error };
}

test('the catalogue only takes a tram under its 10-prefixed ZET ID', () => {
  assert.deepEqual(save('tram', '482'), { entry: undefined, status: 400, error: 'ZET ID tramvaja počinje s 10: za tramvaj 482 upišite 10482.' });
  assert.equal(save('tram', '10482').entry._id, '10482');
  assert.equal(save('tram', '22105').entry._id, '22105');
  assert.equal(save('bus', '482').entry._id, '482');
  assert.equal(save('bus', '10482').status, 400);
});

/** Enough of a MongoDB database for the migration: equality filters, including on an array field. */
function fakeDb(data) {
  const matches = (doc, filter) => Object.entries(filter).every(([key, value]) => {
    if (key === 'rareVehicleFollows.vehicleId') return (doc.rareVehicleFollows ?? []).some(follow => follow.vehicleId === value);
    return doc[key] === value;
  });
  const collections = {};
  for (const [name, docs] of Object.entries(data)) {
    const store = new Map(docs.map(doc => [doc._id, structuredClone(doc)]));
    collections[name] = {
      store,
      find: filter => ({ toArray: async () => [...store.values()].filter(doc => matches(doc, filter)).map(doc => structuredClone(doc)) }),
      findOne: async filter => structuredClone([...store.values()].find(doc => matches(doc, filter)) ?? null),
      insertOne: async doc => {
        if (store.has(doc._id)) throw Object.assign(new Error('duplicate key'), { code: 11000 });
        store.set(doc._id, structuredClone(doc));
      },
      deleteOne: async ({ _id }) => { store.delete(_id); },
      updateOne: async ({ _id }, { $set }) => { Object.assign(store.get(_id), structuredClone($set)); }
    };
  }
  return { collection: name => collections[name], collections };
}
const quiet = { info() {}, warn() {} };

test('moves rare trams, their followers and tram photos to 10-prefixed IDs and leaves everything else', async () => {
  const db = fakeDb({
    dashboard_rare_vehicles: [
      { _id: '482', type: 'tram', model: 'Tatra T4YU', garageNumber: '482', source: '', rare: true },
      { _id: '2234', type: 'tram', model: 'Crotram TMK 2200', garageNumber: '', source: '', rare: false },
      { _id: '10341', type: 'tram', model: 'Tatra KT4YU', garageNumber: '341', source: '', rare: true },
      { _id: '22105', type: 'tram', model: 'Crotram TMK 2200', garageNumber: '', source: '', rare: true },
      { _id: '382', type: 'bus', model: "MAN NL 323 LION'S CITY", garageNumber: '382', source: '', rare: true }
    ],
    users: [
      { _id: 'a', rareVehicleFollows: [{ vehicleId: '482', language: 'hr' }, { vehicleId: '382', language: 'hr' }] },
      { _id: 'b', rareVehicleFollows: [{ vehicleId: '482', language: 'en' }, { vehicleId: '10482', language: 'en' }] },
      { _id: 'c', rareVehicleFollows: [{ vehicleId: '382', language: 'hr' }] }
    ],
    dashboard_vehicle_photos: [
      { _id: '482', model: 'Tatra T4YU', revision: 'r1', data: 'tram-photo' },
      { _id: '382', model: "MAN NL 323 LION'S CITY", revision: 'r2', data: 'bus-photo' },
      { _id: '102234', model: 'Crotram TMK 2200', revision: 'r3', data: 'already-prefixed' }
    ]
  });

  const moved = await migrateTramIds(db, quiet);
  assert.deepEqual(moved, { rareVehicles: 2, follows: 2, photos: 1, skipped: [] });

  const { dashboard_rare_vehicles: rare, users, dashboard_vehicle_photos: photos } = db.collections;
  assert.deepEqual([...rare.store.keys()].sort(), ['102234', '10341', '10482', '22105', '382']);
  assert.deepEqual(rare.store.get('10482'), { _id: '10482', type: 'tram', model: 'Tatra T4YU', garageNumber: '482', source: '', rare: true });
  assert.equal(rare.store.get('102234').rare, false);
  assert.deepEqual(users.store.get('a').rareVehicleFollows, [{ vehicleId: '10482', language: 'hr' }, { vehicleId: '382', language: 'hr' }]);
  // A user who already followed both ends up following the tram once.
  assert.deepEqual(users.store.get('b').rareVehicleFollows, [{ vehicleId: '10482', language: 'en' }]);
  assert.deepEqual(users.store.get('c').rareVehicleFollows, [{ vehicleId: '382', language: 'hr' }]);
  assert.deepEqual([...photos.store.keys()].sort(), ['102234', '10482', '382']);
  assert.equal(photos.store.get('10482').data, 'tram-photo');
  assert.equal(photos.store.get('382').data, 'bus-photo');

  // Running again (every server start) changes nothing.
  assert.deepEqual(await migrateTramIds(db, quiet), { rareVehicles: 0, follows: 0, photos: 0, skipped: [] });
});

test('finishes a half-done move and keeps both records when the target holds another vehicle', async () => {
  const db = fakeDb({
    dashboard_rare_vehicles: [
      // A crash after the insert left both copies.
      { _id: '415', type: 'tram', model: 'Tatra T4YU', garageNumber: '415', source: '', rare: true },
      { _id: '10415', type: 'tram', model: 'Tatra T4YU', garageNumber: '415', source: '', rare: true },
      // Different vehicles: an admin must decide.
      { _id: '330', type: 'tram', model: 'Tatra KT4YU', garageNumber: '', source: '', rare: true },
      { _id: '10330', type: 'tram', model: 'Something else', garageNumber: '', source: '', rare: true }
    ],
    users: [],
    dashboard_vehicle_photos: [
      { _id: '330', model: 'Tatra KT4YU', revision: 'old', data: 'a' },
      { _id: '10330', model: 'Tatra KT4YU', revision: 'new', data: 'b' }
    ]
  });
  const moved = await migrateTramIds(db, quiet);
  assert.equal(moved.rareVehicles, 1);
  assert.deepEqual(moved.skipped, ['rare 330: 10330 already holds another vehicle', 'photo 330: 10330 already has another photo']);
  assert.deepEqual([...db.collections.dashboard_rare_vehicles.store.keys()].sort(), ['10330', '10415', '330']);
  assert.deepEqual([...db.collections.dashboard_vehicle_photos.store.keys()].sort(), ['10330', '330']);
});
