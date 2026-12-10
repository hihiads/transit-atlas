import assert from 'node:assert/strict';
import test from 'node:test';
import { zetVehicleType } from './zetFleet.js';

test('vehicle type follows the vehicle, not the line', () => {
  assert.equal(zetVehicleType('437', 3), 'bus', 'bus 437 on night line 35');
  assert.equal(zetVehicleType('437', 0), 'bus', 'replacement bus on a tram line');
  assert.equal(zetVehicleType('10437', 3), 'tram', 'tram 437 even if the line says bus');
  assert.equal(zetVehicleType('102235', 0), 'tram');
  assert.equal(zetVehicleType('22105', 3), 'tram', 'TMK 2200 without the prefix');
  assert.equal(zetVehicleType(null, 0), 'tram');
  assert.equal(zetVehicleType(null, 3), 'bus');
  assert.equal(zetVehicleType(null, NaN), 'unknown');
});
