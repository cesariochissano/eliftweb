import assert from 'node:assert/strict';
import test from 'node:test';
import {
    parseTripDistance,
    parseTripDuration,
    parseTripMoney,
    validateGuestRiderInput,
    validateRouteSetupStep,
    validateTripRequest
} from '../src/services/trip-request.validation.ts';
import {
    ELIFT_LEGAL_SECTIONS,
    resolveLegalSection
} from '../src/pages/terms-sections.ts';

const validRequest = {
    origin: 'Baixa, Maputo',
    destination: 'Costa do Sol, Maputo',
    price: 450,
    distance: '10.2 km',
    duration: '31 min',
    serviceId: 'drive',
    paymentMethod: 'CASH',
    originLat: -25.9692,
    originLng: 32.5732,
    destLat: -25.9122,
    destLng: 32.6347
};

test('parses Postgres money strings and numeric prices reliably', () => {
    assert.equal(parseTripMoney(930), 930);
    assert.equal(parseTripMoney('MT930.00'), 930);
    assert.equal(parseTripMoney('MTn 930,00'), 930);
    assert.equal(parseTripMoney('$1,250.50'), 1250.5);
    assert.equal(parseTripMoney('1.250,50 MT'), 1250.5);
    assert.ok(Number.isNaN(parseTripMoney(null)));
    assert.ok(Number.isNaN(parseTripMoney('')));
});

test('parses only positive trip distances and durations', () => {
    assert.equal(parseTripDistance('10.2 km'), 10.2);
    assert.equal(parseTripDistance('0 km'), null);
    assert.equal(parseTripDistance('NaN km'), null);
    assert.equal(parseTripDuration('31 min'), 31);
    assert.equal(parseTripDuration('-1 min'), null);
    assert.equal(parseTripDuration('3.5 min'), null);
});

test('accepts a complete cash request with valid Maputo coordinates', () => {
    assert.equal(validateTripRequest(validRequest), null);
});

test('rejects incomplete, invalid-fare, invalid-service, and invalid guest-rider requests', () => {
    assert.match(validateTripRequest({ ...validRequest, origin: ' ' }), /origem e o destino/);
    assert.match(validateTripRequest({ ...validRequest, price: Number.NaN }), /tarifa calculada/);
    assert.match(validateTripRequest({ ...validRequest, serviceId: 'unknown' }), /serviço seleccionado/);
    assert.match(validateTripRequest({ ...validRequest, paymentMethod: 'WALLET' }), /carteira.*indisponível/);
    assert.match(validateTripRequest({ ...validRequest, paymentMethod: 'CARD' }), /método de pagamento/);
    assert.match(validateTripRequest({ ...validRequest, guestPhone: '841234567' }), /nome de quem vai viajar/);
    assert.match(validateTripRequest({ ...validRequest, guestName: 'Ana', guestPhone: '123' }), /número de telemóvel válido/);
    assert.equal(
        validateTripRequest({ ...validRequest, guestName: 'Ana Mabunda', guestPhone: '84 123 4567', notes: 'Portão verde' }),
        null
    );
});

test('validateRouteSetupStep gates Continuar transition on valid pickup, destination, and optional guest rider', () => {
    const validPickup = { lat: -25.9692, lng: 32.5732, address: 'Baixa' };
    const validDest = { lat: -25.9122, lng: 32.6347, address: 'Costa do Sol' };

    assert.match(validateRouteSetupStep({ pickup: null, destination: validDest }) || '', /partida válido/);
    assert.match(validateRouteSetupStep({ pickup: validPickup, destination: null }) || '', /destino para continuar/);
    assert.equal(validateRouteSetupStep({ pickup: validPickup, destination: validDest }), null);

    assert.match(
        validateGuestRiderInput({ enabled: true, name: 'A', phone: '841234567' }) || '',
        /nome de quem vai viajar/
    );
    assert.match(
        validateRouteSetupStep({
            pickup: validPickup,
            destination: validDest,
            guestRider: { enabled: true, name: 'Maria', phone: '000' }
        }) || '',
        /telemóvel válido/
    );
    assert.equal(
        validateRouteSetupStep({
            pickup: validPickup,
            destination: validDest,
            guestRider: { enabled: true, name: 'Maria Sithole', phone: '+258 84 123 4567', notes: 'Portão verde' }
        }),
        null
    );
});

test('legal center resolves structured eLift sections safely', () => {
    assert.equal(ELIFT_LEGAL_SECTIONS.length, 9);
    assert.deepEqual(
        ELIFT_LEGAL_SECTIONS.map((s) => s.id),
        ['termos', 'tipos', 'comissoes', 'motoristas', 'passageiros', 'frotas', 'privacidade', 'seguranca', 'protecao']
    );
    assert.equal(resolveLegalSection('tipos'), 'tipos');
    assert.equal(resolveLegalSection('COMISSOES'), 'comissoes');
    assert.equal(resolveLegalSection('motoristas'), 'motoristas');
    assert.equal(resolveLegalSection('passageiros'), 'passageiros');
    assert.equal(resolveLegalSection('frotas'), 'frotas');
    assert.equal(resolveLegalSection('privacidade'), 'privacidade');
    assert.equal(resolveLegalSection('SEGURANCA'), 'seguranca');
    assert.equal(resolveLegalSection('protecao'), 'protecao');
    assert.equal(resolveLegalSection('desconhecido'), 'termos');
    assert.equal(resolveLegalSection(null), 'termos');
});
