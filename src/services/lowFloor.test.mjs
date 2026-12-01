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
const zetTramModel = load('zetTramModel');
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

test('reads the tram model from the garage number', () => {
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '2234' }), 'full');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '102105' }), 'partial');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: '415' }), 'none');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: null, garageNumber: '2405' }), 'full');
  assert.equal(vehicleLowFloor({ type: 'tram', zetId: null }), null);
  assert.equal(isStepFree({ type: 'tram', zetId: '2105' }), true);
  assert.equal(isStepFree({ type: 'tram', zetId: '320' }), false);
  assert.equal(isStepFree({ type: 'tram', zetId: null }), false);
  assert.equal(isStepFree({ type: 'bus', zetId: null }), true);
});
