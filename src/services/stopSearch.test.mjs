import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('./stopSearch.ts', import.meta.url), 'utf8');
const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const exports = {};
runInNewContext(script, { exports });
const { normalizeName, searchStops, nearestStop } = exports;

// Polja iz vm konteksta imaju drugi prototip; Array.from ih prebacuje u ovaj kontekst za deepEqual
const names = groups => Array.from(groups, group => group.name);
const ids = list => Array.from(list, item => item.id);
const stop = (id, name, lat = 45.8, lon = 16) => ({ id, name, lat, lon });
const stops = [
  stop('1', 'Glavni kolodvor', 45.805, 15.98),
  stop('2', 'Glavni kolodvor', 45.806, 15.985),
  stop('3', 'Črnomerec', 45.81, 15.93),
  stop('4', 'Trg bana Jelačića', 45.813, 15.977),
  stop('5', 'Kolodvorska'),
  stop('6', 'Šestinski dol'),
  stop('7', 'Đuro Salaj'),
];

test('normalizes Croatian letters and punctuation', () => {
  assert.equal(normalizeName('  Črnomerec '), 'crnomerec');
  assert.equal(normalizeName('Đuro Šalaj - ž'), 'duro salaj z');
  assert.equal(normalizeName('Trg bana Jelačića'), 'trg bana jelacica');
});

test('finds stops without typing diacritics and groups same-name stops', () => {
  assert.deepEqual(names(searchStops(stops, 'crnomerec')), ['Črnomerec']);
  assert.deepEqual(names(searchStops(stops, 'jelacica')), ['Trg bana Jelačića']);
  assert.deepEqual(ids(searchStops(stops, 'duro')[0].stops), ['7']);
  const glavni = searchStops(stops, 'glavni');
  assert.equal(glavni.length, 1);
  assert.deepEqual(ids(glavni[0].stops), ['1', '2']);
});

test('ranks exact and prefix matches above matches inside the name', () => {
  assert.deepEqual(names(searchStops(stops, 'kolodvor')), ['Kolodvorska', 'Glavni kolodvor']);
  assert.deepEqual(names(searchStops(stops, 'glavni kolodvor')), ['Glavni kolodvor']);
});

test('requires every word and ignores very short queries', () => {
  assert.deepEqual(names(searchStops(stops, 'trg jelacica')), ['Trg bana Jelačića']);
  assert.deepEqual(names(searchStops(stops, 'trg crnomerec')), []);
  assert.deepEqual(names(searchStops(stops, 'g')), []);
  assert.deepEqual(names(searchStops(stops, '   ')), []);
});

test('picks the stop of a group nearest to the given point', () => {
  const [group] = searchStops(stops, 'glavni');
  assert.equal(nearestStop(group, [45.8059, 15.9849]).id, '2');
  assert.equal(nearestStop(group, [45.805, 15.979]).id, '1');
});

test('limits the number of groups', () => {
  const many = Array.from({ length: 30 }, (_, i) => stop(String(i), `Ulica ${i}`));
  assert.equal(searchStops(many, 'ulica', 5).length, 5);
});
