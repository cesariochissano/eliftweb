import test from 'node:test';
import assert from 'node:assert/strict';
import {
    applyEliftLightThemeToStyle,
    buildRasterFallbackStyle,
    getRoutePaintSpec,
} from '../src/services/map-style.service.ts';

test('applyEliftLightThemeToStyle applies eLift light colors and inserts 3D buildings below symbols', () => {
    const mockStyle = {
        version: 8,
        sources: {
            openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
        },
        layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#eee' } },
            { id: 'water', type: 'fill', paint: { 'fill-color': '#abc' } },
            { id: 'park', type: 'fill', paint: { 'fill-color': '#cde' } },
            { id: 'highway-primary', type: 'line', paint: { 'line-color': '#ddd' } },
            { id: 'place_city', type: 'symbol', layout: { 'text-field': '{name}' }, paint: { 'text-color': '#000' } },
        ],
    };

    const themed = applyEliftLightThemeToStyle(mockStyle);
    assert.equal(themed.name, 'eLift Light 3D');

    const bg = themed.layers.find((l) => l.id === 'background');
    assert.equal(bg?.paint?.['background-color'], '#f4f6f3');

    const buildingsIdx = themed.layers.findIndex((l) => l.id === 'elift-3d-buildings');
    const symbolIdx = themed.layers.findIndex((l) => l.id === 'place_city');
    assert.ok(buildingsIdx > 0);
    assert.ok(buildingsIdx < symbolIdx);
    assert.equal(themed.layers[buildingsIdx].type, 'fill-extrusion');
    assert.equal(themed.layers[buildingsIdx].source, 'openmaptiles');
});

test('buildRasterFallbackStyle produces a valid MapLibre v8 raster style', () => {
    const style = buildRasterFallbackStyle('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    assert.equal(style.version, 8);
    assert.ok(style.sources['elift-raster-tiles']);
    assert.equal(style.layers.some((l) => l.type === 'raster'), true);
});

test('getRoutePaintSpec returns eLift green route colors across trip, pickup, and offer states', () => {
    const trip = getRoutePaintSpec('trip');
    const pickup = getRoutePaintSpec('pickup');
    const offer = getRoutePaintSpec('offer');

    assert.equal(trip.coreColor, '#10d772');
    assert.equal(pickup.coreColor, '#10d772');
    assert.equal(offer.coreColor, '#10d772');
    assert.ok(Array.isArray(offer.dashArray));
    assert.ok(trip.casingWidth > trip.coreWidth);
});
