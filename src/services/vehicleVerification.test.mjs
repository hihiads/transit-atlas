import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// Loads the TypeScript services the same way lowFloor.test.mjs does, without a bundler.
function load(name, modules = {}) {
  const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  runInNewContext(script, { exports, Number, require: id => modules[id] });
  return exports;
}
const zetTramModel = load('zetTramModel');
const { lowFloorLevel, vehicleLowFloor, isStepFree } = load('lowFloor', { './zetTramModel': zetTramModel });
const { tramModelByNumber, zetTramNumber } = zetTramModel;

// Every verified fleet range: [first, last, model, floor level]. A verified tram has a model and a floor level.
const verifiedRanges = [
  [2201, 2299, 'Crotram TMK 2200', 'full'],
  [22100, 22140, 'Crotram TMK 2200', 'full'],
  [2301, 2302, 'Crotram TMK 2300', 'full'],
  [2401, 2440, 'Končar TMK 2400', 'full'],
  [2101, 2116, 'TMK 2100', 'partial'],
  [1001, 1011, 'Adtranz GT6M', 'full'],
  [301, 350, 'Tatra KT4YU', 'none'],
  [401, 494, 'Tatra T4YU', 'none'],
];

function numbersIn([first, last]) {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

test('provjerena vozila: every tram in the known fleet has a model, a floor level and the right filter result', () => {
  const verified = verifiedRanges.flatMap(([first, last, model, level]) =>
    numbersIn([first, last]).map(number => ({ number, model, level })));
  // 99 + 41 + 2 + 40 + 16 + 11 + 50 + 94 trams. A change to the fleet ranges must update this count on purpose.
  assert.equal(verified.length, 353);

  for (const { number, model, level } of verified) {
    const garage = String(number);
    // Garage number alone (no ZET ID in the feed)
    assert.equal(tramModelByNumber(garage), model, `garage ${garage}`);
    assert.equal(vehicleLowFloor({ type: 'tram', zetId: null, garageNumber: garage }), level, `garage ${garage}`);
    assert.equal(isStepFree({ type: 'tram', zetId: null, garageNumber: garage }), level !== 'none', `garage ${garage}`);

    // Live feed ID: 10 + garage number, except TMK 2200 trams 22100–22140 which have no prefix
    const zetId = number >= 22100 ? garage : `10${garage}`;
    assert.equal(zetTramNumber(zetId), number, `zetId ${zetId}`);
    assert.equal(lowFloorLevel('tram', model), level, `model ${model}`);
    assert.equal(vehicleLowFloor({ type: 'tram', zetId }), level, `zetId ${zetId}`);
    assert.equal(isStepFree({ type: 'tram', zetId }), level !== 'none', `zetId ${zetId}`);
  }
});

test('neprovjerena vozila: every number outside the known fleet has no model, no floor level and is hidden by the filter', () => {
  const known = new Set(verifiedRanges.flatMap(([first, last]) => numbersIn([first, last])));
  const unverified = [];
  // Covers the whole plausible garage range, including gaps inside the known ranges and the 22141–22199 gap
  for (let number = 1; number <= 30000; number += 1) if (!known.has(number)) unverified.push(number);
  assert.equal(unverified.length, 30000 - known.size);

  for (const number of unverified) {
    const garage = String(number);
    assert.equal(tramModelByNumber(garage), null, `garage ${garage}`);
    assert.equal(vehicleLowFloor({ type: 'tram', zetId: null, garageNumber: garage }), null, `garage ${garage}`);
    assert.equal(isStepFree({ type: 'tram', zetId: null, garageNumber: garage }), false, `garage ${garage}`);

    // A tram ID with the 10 prefix for an unknown number is also unverified
    const zetId = `10${garage}`;
    if (zetTramNumber(zetId) === null) continue;
    assert.equal(vehicleLowFloor({ type: 'tram', zetId }), null, `zetId ${zetId}`);
    assert.equal(isStepFree({ type: 'tram', zetId }), false, `zetId ${zetId}`);
  }

  // Malformed or missing identifiers never produce a model
  for (const garage of [null, undefined, '', '0', '12', '123456', '2201a', 'abc', ' 2201', '-2201']) {
    assert.equal(tramModelByNumber(garage), null, JSON.stringify(garage));
    assert.equal(isStepFree({ type: 'tram', zetId: null, garageNumber: garage }), false, JSON.stringify(garage));
  }
  for (const zetId of [null, undefined, '', '10', '1', '482', '22141', '22199', '10abc']) {
    assert.equal(vehicleLowFloor({ type: 'tram', zetId }), null, JSON.stringify(zetId));
    assert.equal(isStepFree({ type: 'tram', zetId }), false, JSON.stringify(zetId));
  }
});
