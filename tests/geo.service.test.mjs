import test from 'node:test';
import assert from 'node:assert/strict';
import { GeoService } from '../src/services/geo.service.ts';

test('accepts finite coordinates within latitude and longitude bounds', () => {
    assert.equal(GeoService.isValidCoordinates(-25.9692, 32.5732), true);
    assert.equal(GeoService.isValidCoordinates(90, 180), true);
    assert.equal(GeoService.isValidCoordinates(-90, -180), true);
    assert.equal(GeoService.isValidCoordinates(0, 32.5732), true);
    assert.equal(GeoService.isValidCoordinates(-25.9692, 0), true);
});

test('rejects missing, non-finite, out-of-range and null-island coordinates', () => {
    assert.equal(GeoService.isValidCoordinates(undefined, 32.5732), false);
    assert.equal(GeoService.isValidCoordinates(-25.9692, undefined), false);
    assert.equal(GeoService.isValidCoordinates('0', '0'), false);
    assert.equal(GeoService.isValidCoordinates(Number.NaN, 32.5732), false);
    assert.equal(GeoService.isValidCoordinates(-25.9692, Number.POSITIVE_INFINITY), false);
    assert.equal(GeoService.isValidCoordinates(90.01, 32.5732), false);
    assert.equal(GeoService.isValidCoordinates(-25.9692, 180.01), false);
    assert.equal(GeoService.isValidCoordinates(0, 0), false);
});
