import test from 'node:test';
import assert from 'node:assert/strict';
import {
    formatAuthErrorMessage,
    formatMozPhoneDisplay,
    hasSeenWelcomeOnboarding,
    isValidMozPhoneDigits,
    markWelcomeOnboardingSeen,
    normalizeMozPhoneDigits,
} from '../src/pages/auth/auth-helpers.ts';

test('normalizes and formats Mozambican mobile phone numbers cleanly', () => {
    assert.equal(normalizeMozPhoneDigits('+258 84 123 4567'), '841234567');
    assert.equal(normalizeMozPhoneDigits('841234567999'), '841234567');
    assert.equal(formatMozPhoneDisplay('841234567'), '84 123 4567');
    assert.equal(isValidMozPhoneDigits('84 123 4567'), true);
    assert.equal(isValidMozPhoneDigits('82 000 0000'), true);
    assert.equal(isValidMozPhoneDigits('21 123 4567'), false);
    assert.equal(isValidMozPhoneDigits('8412345'), false);
});

test('translates common Supabase Auth errors into natural Portuguese messages', () => {
    assert.equal(
        formatAuthErrorMessage(new Error('Invalid login credentials'), 'Erro'),
        'E-mail ou palavra-passe incorrectos. Verifique os seus dados e tente novamente.'
    );
    assert.equal(
        formatAuthErrorMessage(new Error('Email not confirmed'), 'Erro'),
        'Confirme primeiro o seu endereço de e-mail através do link enviado para a sua caixa de entrada.'
    );
    assert.equal(
        formatAuthErrorMessage(new Error('Unsupported phone provider'), 'Erro'),
        'O envio de SMS está indisponível de momento. Entre com Google ou E-mail.'
    );
    assert.equal(
        formatAuthErrorMessage(null, 'Falha padrão'),
        'Falha padrão'
    );
});

test('tracks first-open welcome onboarding completion cleanly', () => {
    const store = new Map();
    const fakeStorage = {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, val) => {
            store.set(key, val);
        },
    };
    assert.equal(hasSeenWelcomeOnboarding(fakeStorage), false);
    markWelcomeOnboardingSeen(fakeStorage);
    assert.equal(hasSeenWelcomeOnboarding(fakeStorage), true);
});
