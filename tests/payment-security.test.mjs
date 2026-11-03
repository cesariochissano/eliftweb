import assert from 'node:assert/strict';
import test from 'node:test';
import { initiateMpesaPayment } from '../src/lib/mpesa.ts';
import { initiateEmolaPayment } from '../src/lib/emola.ts';
import { processCardPayment } from '../src/lib/credit_card.ts';

test('M-Pesa mock cannot report a client-side payment success', async () => {
    await assert.rejects(
        initiateMpesaPayment('258841234567', 100, 'test-reference'),
        /integração segura no servidor ainda não configurada/
    );
});

test('eMola mock cannot report a client-side payment success', async () => {
    await assert.rejects(
        initiateEmolaPayment('258861234567', 100, 'test-reference'),
        /integração segura no servidor ainda não configurada/
    );
});

test('card mock cannot accept card details as a successful payment', async () => {
    await assert.rejects(
        processCardPayment({ cardNumber: '4111111111111111', expiry: '12/30', cvc: '123', holderName: 'Test' }, 100),
        /integração tokenizada no servidor ainda não configurada/
    );
});
