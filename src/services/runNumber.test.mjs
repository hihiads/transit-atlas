import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('./runNumber.ts', import.meta.url), 'utf8');
const exports = {};
runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports, Number });
const { zetRunNumber } = exports;

test('vozni red iz ZET trip_id', () => {
  assert.equal(zetRunNumber('0_20_23402_234_10163'), '234/2');
  assert.equal(zetRunNumber('0_20_27701_284_10163'), '277/1');
  assert.equal(zetRunNumber('0_20_804_8_11641'), '8/4');
  assert.equal(zetRunNumber('0_20_1211_12_12583'), '12/11');
  assert.equal(zetRunNumber('nepoznato'), null);
  assert.equal(zetRunNumber(undefined), null);
});
