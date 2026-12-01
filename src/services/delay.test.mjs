import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(name) {
  const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  runInNewContext(script, { exports, Math, Number });
  return exports;
}
const { delayInfo } = load('delay');
const { distanceMeters, walkingMinutes } = load('geo');
const plain = value => JSON.parse(JSON.stringify(value));

test('classifies delays, with under 90 s counting as on time', () => {
  assert.deepEqual(plain(delayInfo(0)), { kind: 'onTime', minutes: 0, tone: 'ok' });
  assert.deepEqual(plain(delayInfo(89)), { kind: 'onTime', minutes: 0, tone: 'ok' });
  assert.deepEqual(plain(delayInfo(-60)), { kind: 'onTime', minutes: 0, tone: 'ok' });
  assert.deepEqual(plain(delayInfo(90)), { kind: 'late', minutes: 2, tone: 'late' });
  assert.deepEqual(plain(delayInfo(180)), { kind: 'late', minutes: 3, tone: 'late' });
  assert.deepEqual(plain(delayInfo(300)), { kind: 'late', minutes: 5, tone: 'severe' });
  assert.deepEqual(plain(delayInfo(-240)), { kind: 'early', minutes: 4, tone: 'ok' });
});

test('missing or invalid delay gives nothing to show', () => {
  for (const value of [null, undefined, NaN, Infinity]) assert.equal(delayInfo(value), null);
});

test('distance and walking time', () => {
  // Trg bana Jelačića -> Glavni kolodvor, oko 1 km
  const meters = distanceMeters(45.8131, 15.9772, 45.8046, 15.9788);
  assert.ok(meters > 900 && meters < 1000, String(meters));
  assert.equal(distanceMeters(45.8, 16, 45.8, 16), 0);
  assert.equal(walkingMinutes(0), 1);
  assert.equal(walkingMinutes(80), 1);
  assert.equal(walkingMinutes(400), 5);
  assert.equal(walkingMinutes(1000), 13);
});
