import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(name, modules = {}) {
  const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  runInNewContext(script, { exports, Number, require: id => modules[id] });
  return exports;
}
const zetTramModelModule = load('zetTramModel');
const zetTramModel = zetTramModelModule;
const { lowFloorLevel, vehicleLowFloor, isStepFree } = load('lowFloor', { './zetTramModel': zetTramModel });

test('classifies ZET tram models by floor height', () => {
  assert.equal(lowFloorLevel('tram', 'Crotram TMK 2200'), 'full');
  assert.equal(lowFloorLevel('tram', 'Crotram TMK 2300'), 'full');
  assert.equal(lowFloorLevel('tram', 'Končar TMK 2400'), 'full');
  assert.equal(lowFloorLevel('tram', 'TMK 2100'), 'partial');
  assert.equal(lowFloorLevel('tram', 'Tatra T4YU'), 'none');
  assert.equal(lowFloorLevel('tram', 'Tatra KT4YU'), 'none');
  assert.equal(lowFloorLevel('tram', 'Adtranz GT6M'), 'none');
  assert.equal(lowFloorLevel('tram', null), null);
  assert.equal(lowFloorLevel('unknown', null), null);
  assert.equal(lowFloorLevel('bus', null), 'full');
});

test('reads the tram model from the ZET ID, which is 10 + the garage number', () => {
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '102234' }), 'full');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '22135' }), 'full');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '102105' }), 'partial');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '10415' }), 'none');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '10315' }), 'none');
  // Without a ZET ID the garage number is the bare tram number.
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: null, garageNumber: '2405' }), 'full');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: null }), null);
  // A bare number is a bus ID, never a tram.
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '482' }), null);
  assert.equal(isStepFree({ type: 'tram', zetId: '102105' }), true);
  assert.equal(isStepFree({ type: 'tram', zetId: '10320' }), false);
  assert.equal(isStepFree({ type: 'tram', zetId: null }), false);
  assert.equal(isStepFree({ type: 'bus', zetId: null }), true);
});

test('tells tram ZET IDs from bus IDs', () => {
  const { zetTramNumber, zetTramModel } = zetTramModelModule;
  assert.equal(zetTramNumber('10482'), 482);
  assert.equal(zetTramNumber('102234'), 2234);
  assert.equal(zetTramNumber('101005'), 1005);
  assert.equal(zetTramNumber('22100'), 22100);
  assert.equal(zetTramNumber('22141'), null);
  for (const bus of ['482', '382', '102', '2234', '1005', '11']) assert.equal(zetTramNumber(bus), null, bus);
  assert.equal(zetTramModel('10482'), 'Tatra T4YU');
  assert.equal(zetTramModel('10341'), 'Tatra KT4YU');
  assert.equal(zetTramModel('482'), null);
});
