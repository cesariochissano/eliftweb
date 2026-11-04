import test from 'node:test';
import assert from 'node:assert/strict';
import { currentPickupFromGps } from '../src/services/trip-location.ts';

test('current GPS position becomes the default pickup', () => {
    assert.deepEqual(currentPickupFromGps(-25.9561, 32.5819), {
        lat: -25.9561,
        lng: 32.5819,
        address: 'Sua localização atual'
    });
});

test('current pickup is unavailable until GPS coordinates are valid', () => {
    assert.equal(currentPickupFromGps(null, null), null);
    assert.equal(currentPickupFromGps(-25.9, null), null);
    assert.equal(currentPickupFromGps(91, 32.5), null);
    assert.equal(currentPickupFromGps(0, 0), null);
});
