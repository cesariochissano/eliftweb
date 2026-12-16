import test from 'node:test';
import assert from 'node:assert/strict';
import {
    isForbiddenPublicPlaceName,
    validateMapContributionInput,
} from '../src/services/map-contributions.validation.ts';

test('blocks personal or generic labels when contributing public places', () => {
    assert.equal(isForbiddenPublicPlaceName('Minha casa'), true);
    assert.equal(isForbiddenPublicPlaceName('Casa'), true);
    assert.equal(isForbiddenPublicPlaceName('Aqui'), true);
    assert.equal(isForbiddenPublicPlaceName('12345'), true);
    assert.equal(isForbiddenPublicPlaceName('Restaurante Buraco da Velha'), false);
});

test('validates required category, subtype and Mozambique coordinates for Melhorar o Mapa', () => {
    const missingCoords = validateMapContributionInput({
        contributionType: 'add_place',
        title: 'Farmácia Moderna',
        category: 'pharmacy',
        lat: null,
        lng: null,
    });
    assert.equal(missingCoords.valid, false);

    const outsideMz = validateMapContributionInput({
        contributionType: 'add_place',
        title: 'Restaurante Lisboa',
        category: 'restaurant',
        lat: 38.7223,
        lng: -9.1393,
    });
    assert.equal(outsideMz.valid, false);

    const privateLabel = validateMapContributionInput({
        contributionType: 'add_place',
        title: 'Minha Casa',
        category: 'other',
        lat: -25.9508,
        lng: 32.4545,
    });
    assert.equal(privateLabel.valid, false);

    const missingCat = validateMapContributionInput({
        contributionType: 'add_place',
        title: 'Restaurante Buraco da Velha',
        category: '',
        lat: -25.9508,
        lng: 32.4545,
    });
    assert.equal(missingCat.valid, false);

    const validPlace = validateMapContributionInput({
        contributionType: 'add_place',
        title: 'Restaurante Buraco da Velha',
        category: 'restaurant',
        bairro: 'Hanhane / Matola 700',
        city: 'Matola',
        lat: -25.9508,
        lng: 32.4545,
    });
    assert.deepEqual(validPlace, { valid: true });

    const validObject = validateMapContributionInput({
        contributionType: 'add_object',
        title: 'Paragem Matola 700',
        objectSubtype: 'Paragem de chapa / autocarro',
        lat: -25.951,
        lng: 32.454,
    });
    assert.deepEqual(validObject, { valid: true });
});
