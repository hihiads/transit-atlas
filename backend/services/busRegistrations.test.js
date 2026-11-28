import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBusFleet } from './busRegistrations.js';

const post = (id, lines) => `<div class="inner" data-msgid="${id}">${lines.join('<br>')}</div>`;
const tablica = 'garažni broj -- tablica';
const dubrava = 'garažni broj -- registracija';

test('resolves plates and depots from active ZET fleet posts without assigning conflicting records', () => {
  const page = [
    post('29388', [tablica, '<b>11 -- ZG-1001-AB</b>&nbsp;ex ZG-5999-XZ -- MAN Lion&#39;s City 18E', '*12 -- ZG-1002-AB',
      '15 -- ZG-1005-AB', '17 -- ZG-2002-AB', '19 -- ZG-1009-AB -- Model A']),
    post('29389', [tablica, '13 -- ZG-1003-AB -- ex ZG-1000-AB -- Mercedes-Benz Citaro C2', '15 -- ZG-2005-AB', '18 -- ZG-2002-AB', '19 -- ZG-1009-AB -- Model B',
      'PRIJEVOZ OSOBA S INVALIDITETOM:', '55 -- ZG-1055-AB']),
    post('226485', [dubrava, '14 -- ZG-1004-AB', '------------', '56 -- ZG-1056-AB']),
    post('99999', [tablica, '99 -- ZG-1099-AB'])
  ].join('');
  assert.deepEqual([...parseBusFleet(page)], [
    ['11', { registrationNumber: 'ZG-1001-AB', depot: 'Podsused', model: "MAN Lion's City 18E" }],
    ['19', { registrationNumber: 'ZG-1009-AB', depot: null, model: null }],
    ['13', { registrationNumber: 'ZG-1003-AB', depot: 'Dubrava', model: 'Mercedes-Benz Citaro C2' }],
    ['14', { registrationNumber: 'ZG-1004-AB', depot: 'Velika Gorica', model: null }]
  ]);
  assert.equal(parseBusFleet(page.replace('data-msgid="29389"', 'data-msgid="32"')), null);
});
