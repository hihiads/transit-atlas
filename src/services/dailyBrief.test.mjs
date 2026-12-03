import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(name, modules = {}) {
  const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
  const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  runInNewContext(script, { exports, Number, Math, Set, require: id => modules[id] });
  return exports;
}
const zetTramModel = load('zetTramModel');
const lowFloor = load('lowFloor', { './zetTramModel': zetTramModel });
const { dayBrief: briefOf } = load('dailyBrief', { './lowFloor': lowFloor });
// vm-created objects use another realm's prototypes, so compare plain copies
const dayBrief = (...args) => JSON.parse(JSON.stringify(briefOf(...args)));

test('counts vehicles, types, rare vehicles, floor levels, unknown trams and lines for one day', () => {
  const day = [
    { zetId: '482', type: 'bus', firstSeenAt: 0, lines: [{ line: '212', firstSeenAt: 0 }] },           // bus: always step-free
    { zetId: '102234', type: 'tram', firstSeenAt: 0, lines: [{ line: '4', firstSeenAt: 0 }, { line: '17', firstSeenAt: 0 }] }, // TMK 2200: full
    { zetId: '10482', type: 'tram', firstSeenAt: 0, lines: [{ line: '11', firstSeenAt: 0 }] },          // Tatra T4YU: high-floor
    { zetId: '10999', type: 'tram', firstSeenAt: 0, lines: [{ line: '4', firstSeenAt: 0 }] },           // garage 999: unknown model
    { zetId: '102105', type: 'tram', firstSeenAt: 0, lines: [{ line: '4', firstSeenAt: 0 }] },          // TMK 2100: partly low-floor
  ];
  const brief = dayBrief(day, new Set(['102234', '482']));
  assert.deepEqual(brief, {
    vehicles: 5,
    buses: 1,
    trams: 4,
    rare: 2,
    lowFloor: 3,      // bus + TMK 2200 + TMK 2100
    highFloor: 1,     // Tatra
    unknownModel: 1, // tram with no known model
    lines: 4,        // 212, 4, 17, 11 (line 4 counted once)
  });
});

test('an empty day gives zeros, not missing numbers', () => {
  assert.deepEqual(dayBrief([], new Set()), { vehicles: 0, buses: 0, trams: 0, rare: 0, lowFloor: 0, highFloor: 0, unknownModel: 0, lines: 0 });
});
