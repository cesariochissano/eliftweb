import test from 'node:test';
import assert from 'node:assert/strict';
import {
    GeoService,
    formatNominatimAddressParts,
    formatPhotonAddressParts,
    formatSavedPlaceDisplayAddress,
    rankLocationResults,
} from '../src/services/geo.service.ts';
import {
    getMapTileConfig,
    parseMapboxRetrievePayload,
    parseMapboxSuggestPayload,
    markMapboxQuotaLimited,
    resetMapboxCircuitForTests,
} from '../src/services/mapbox.service.ts';
import { searchLocalMzPlaces } from '../src/services/mz-places.data.ts';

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

test('formats full Mozambican Nominatim and Photon addresses without dropping bairro or district', () => {
    const nominatim = formatNominatimAddressParts({
        name: 'Hospital Central de Maputo',
        address: {
            road: 'Av. Agostinho Neto',
            house_number: '116',
            neighbourhood: 'Central',
            city_district: 'KaMpfumo',
            city: 'Cidade de Maputo',
            state: 'Maputo Cidade',
        },
    });
    assert.equal(nominatim.title, 'Hospital Central de Maputo');
    assert.match(nominatim.address, /Av\. Agostinho Neto, n\.º 116/);
    assert.match(nominatim.address, /Central/);
    assert.match(nominatim.address, /KaMpfumo/);

    const photon = formatPhotonAddressParts({
        name: 'Shoprite Matola',
        street: 'EN4',
        locality: 'Matola Sede',
        city: 'Matola',
        state: 'Província de Maputo',
        countrycode: 'MZ',
    });
    assert.equal(photon.title, 'Shoprite Matola');
    assert.match(photon.subtitle, /EN4/);
    assert.match(photon.subtitle, /Matola Sede/);
});

test('searches local Mozambique landmarks accent-insensitively with complete addresses', () => {
    const uem = searchLocalMzPlaces('uem');
    assert.ok(uem.length >= 1);
    assert.match(uem[0].address, /Sommerschield, KaMpfumo, Cidade de Maputo/);

    const baia = searchLocalMzPlaces('baia');
    assert.ok(baia.some((place) => place.title.includes('Baía Mall')));

    const buraco = searchLocalMzPlaces('buraco da velha');
    assert.ok(buraco.some((place) => place.title.includes('Buraco da Velha')));
});

test('ranks POIs above plain streets and neighborhoods for matching queries', () => {
    const ranked = rankLocationResults(
        [
            {
                lat: -25.952,
                lng: 32.456,
                title: 'Rua Buraco',
                subtitle: 'Matola',
                address: 'Rua Buraco, Matola',
                source: 'nominatim',
                placeKind: 'street',
            },
            {
                lat: -25.9508,
                lng: 32.4545,
                title: 'Restaurante Buraco da Velha',
                subtitle: 'EN4, Matola 700, Matola',
                address: 'Restaurante Buraco da Velha · EN4, Matola 700, Matola',
                source: 'catalog',
                placeKind: 'poi',
                isVerified: true,
            },
        ],
        'buraco',
        { lat: -25.96, lng: 32.46 }
    );
    assert.equal(ranked[0].title, 'Restaurante Buraco da Velha');
});

test('formats private saved place display labels without duplicating matching prefixes', () => {
    assert.equal(
        formatSavedPlaceDisplayAddress('Buraco da Velha', 'EN4, Matola 700'),
        'Buraco da Velha · EN4, Matola 700'
    );
    assert.equal(
        formatSavedPlaceDisplayAddress('Buraco da Velha', 'Buraco da Velha · EN4, Matola 700'),
        'Buraco da Velha · EN4, Matola 700'
    );
    assert.equal(formatSavedPlaceDisplayAddress('Casa', ''), 'Casa');
});

test('builds Mapbox tiles when valid public token exists and falls back to OSM when quota circuit opens', () => {
    resetMapboxCircuitForTests();
    const osmDefault = getMapTileConfig({ explicitTileUrl: '', mapboxToken: '' });
    assert.equal(osmDefault.isMapbox, false);
    assert.match(osmDefault.url, /openstreetmap\.org/);

    const mb = getMapTileConfig({ explicitTileUrl: '', mapboxToken: 'pk.test_public_token_123' });
    assert.equal(mb.isMapbox, true);
    assert.equal(mb.isCustomTiles, true);
    assert.match(mb.url, /api\.mapbox\.com/);

    markMapboxQuotaLimited();
    const afterCircuit = getMapTileConfig({ explicitTileUrl: '', mapboxToken: 'pk.test_public_token_123' });
    assert.equal(afterCircuit.isMapbox, false);
    resetMapboxCircuitForTests();
});

test('parses Mapbox Search Box suggest and retrieve payloads safely inside Mozambique bounds', () => {
    const suggestions = parseMapboxSuggestPayload(
        {
            suggestions: [
                {
                    mapbox_id: 'dXJuOm1ieHBvaTpxMTI',
                    name: 'Restaurante Buraco da Velha',
                    feature_type: 'poi',
                    full_address: 'Restaurante Buraco da Velha, EN4, Matola',
                    place_formatted: 'Matola, Província de Maputo',
                    distance: 2450,
                    poi_category_ids: ['restaurant'],
                },
                {
                    mapbox_id: 'skip-cat',
                    name: 'Restaurantes',
                    feature_type: 'category',
                },
            ],
        },
        'session-1'
    );

    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0].placeKind, 'poi');
    assert.equal(suggestions[0].category, 'restaurant');
    assert.equal(suggestions[0].distanceKm, 2.45);

    const resolved = parseMapboxRetrievePayload({
        features: [
            {
                geometry: { coordinates: [32.4545, -25.9508] },
                properties: {
                    name: 'Restaurante Buraco da Velha',
                    full_address: 'EN4, Matola 700, Matola',
                },
            },
        ],
    });
    assert.ok(resolved);
    assert.equal(resolved.lat, -25.9508);
    assert.equal(resolved.lng, 32.4545);
    assert.match(resolved.address, /Restaurante Buraco da Velha/);

    const outsideMz = parseMapboxRetrievePayload({
        features: [{ geometry: { coordinates: [-9.1393, 38.7223] }, properties: { name: 'Lisboa' } }],
    });
    assert.equal(outsideMz, null);
});

test('rankLocationResults attaches distanceKm from biasCoords when missing', () => {
    const ranked = rankLocationResults(
        [
            {
                lat: -25.9508,
                lng: 32.4545,
                title: 'Externato Cantinho do Céu',
                subtitle: 'EN4, Matola',
                address: 'Externato Cantinho do Céu, Matola',
                source: 'photon',
                placeKind: 'poi',
            },
            {
                lat: -25.9841,
                lng: 32.4265,
                title: 'Cantinho Mozal',
                subtitle: 'Rua da Mozal, Matola-Rio',
                address: 'Cantinho Mozal, Matola-Rio',
                source: 'nominatim',
                placeKind: 'poi',
            },
        ],
        'cantinho',
        { lat: -25.9510, lng: 32.4550 }
    );

    assert.equal(ranked.length, 2);
    const externato = ranked.find((r) => r.title === 'Externato Cantinho do Céu');
    const mozal = ranked.find((r) => r.title === 'Cantinho Mozal');
    assert.ok(externato && typeof externato.distanceKm === 'number' && externato.distanceKm < 0.2);
    assert.ok(mozal && typeof mozal.distanceKm === 'number' && mozal.distanceKm > 3);
});
