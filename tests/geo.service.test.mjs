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

test('rejects placeholder Google Maps keys and accepts non-placeholder keys', () => {
    assert.equal(GeoService.hasGoogleMapsApiKey(''), false);
    assert.equal(GeoService.hasGoogleMapsApiKey('INSERIR_API_KEY_AQUI'), false);
    assert.equal(GeoService.hasGoogleMapsApiKey('your-google-maps-api-key'), false);
    assert.equal(GeoService.hasGoogleMapsApiKey('AIzaSyRealExampleKey123456'), true);
});

test('computes deterministic bearings and positive Haversine distance', () => {
    const dist = GeoService.calculateHaversineKm(-25.9692, 32.5732, -25.9122, 32.6347);
    assert.ok(dist > 7 && dist < 11);

    const north = GeoService.calculateBearing({ lat: -25.97, lng: 32.57 }, { lat: -25.96, lng: 32.57 });
    const east = GeoService.calculateBearing({ lat: -25.97, lng: 32.57 }, { lat: -25.97, lng: 32.58 });
    assert.ok(north < 1 || north > 359);
    assert.ok(Math.abs(east - 90) < 2);
});
