import assert from 'node:assert/strict';
import test from 'node:test';

import {
    buildApprovedBackSideMessage,
    buildApprovedBackSideWhatsAppUrl,
    buildDriverNudgeMessage,
    buildWhatsAppNudgeUrl,
    computeDriverOnboardingProgress,
    getApprovedBackSideMissingItems,
    isInAppBrowser,
    isPdfDocumentPath,
    normalizeMozambiquePhoneForWhatsApp,
} from '../src/services/driver-onboarding-core.ts';

test('isPdfDocumentPath detects .pdf ignoring query strings and casing', () => {
    assert.equal(isPdfDocumentPath('uid/license_123.PDF'), true);
    assert.equal(isPdfDocumentPath('uid/license_123.pdf?token=abc'), true);
    assert.equal(isPdfDocumentPath('uid/license_123.jpg'), false);
    assert.equal(isPdfDocumentPath(null), false);
});

test('computeDriverOnboardingProgress returns INCOMPLETO with 0 of 4 when empty', () => {
    const res = computeDriverOnboardingProgress({ document_status: 'PENDING' });
    assert.equal(res.completedCount, 0);
    assert.equal(res.totalCount, 4);
    assert.equal(res.isAllDocsSent, false);
    assert.equal(res.headerBadge.label, 'INCOMPLETO');
    assert.deepEqual(res.missingItems, [
        'Carta de Condução (frente e verso)',
        'BI (frente e verso)',
        'Dados da Viatura',
        'Foto da Viatura',
    ]);
});

test('computeDriverOnboardingProgress requires back side for photo uploads', () => {
    const res = computeDriverOnboardingProgress({
        document_status: 'PENDING',
        license_url: 'u1/license_1.jpg',
        id_card_url: 'u1/id_1.jpg',
        vehicle_photo_url: 'u1/veh_1.jpg',
        vehicle_make: 'Toyota',
        vehicle_model: 'Ractis',
        vehicle_plate: 'ABC 123 MC',
        vehicle_color: 'Branco',
    });
    assert.equal(res.licenseNeedsBack, true);
    assert.equal(res.idCardNeedsBack, true);
    assert.equal(res.isAllDocsSent, false);
    assert.equal(res.completedCount, 2);
    assert.equal(res.headerBadge.label, 'INCOMPLETO');
    assert.deepEqual(res.missingItems, ['Verso da Carta de Condução', 'Verso do BI']);
});

test('computeDriverOnboardingProgress waives back side when front is a combined PDF', () => {
    const res = computeDriverOnboardingProgress({
        document_status: 'PENDING',
        license_url: 'u1/license_1.pdf',
        id_card_url: 'u1/id_1.pdf',
        vehicle_photo_url: 'u1/veh_1.jpg',
        vehicle_make: 'Toyota',
        vehicle_model: 'Ractis',
        vehicle_plate: 'ABC 123 MC',
        vehicle_color: 'Branco',
    });
    assert.equal(res.licenseNeedsBack, false);
    assert.equal(res.idCardNeedsBack, false);
    assert.equal(res.isAllDocsSent, true);
    assert.equal(res.isCompleteForReview, true);
    assert.equal(res.completedCount, 4);
    assert.equal(res.headerBadge.label, 'EM ANÁLISE');
});

test('computeDriverOnboardingProgress handles REJEITADO and APROVADO states accurately', () => {
    const rejected = computeDriverOnboardingProgress({
        document_status: 'PENDING',
        license_url: 'u1/license_1.jpg',
        license_back_url: 'u1/license_back_1.jpg',
        license_back_status: 'REJECTED',
        id_card_url: 'u1/id_1.pdf',
        vehicle_photo_url: 'u1/veh_1.jpg',
        vehicle_make: 'Toyota',
        vehicle_model: 'Vitz',
        vehicle_plate: 'AAA 111 MC',
        vehicle_color: 'Preto',
    });
    assert.equal(rejected.hasRejectedItem, true);
    assert.equal(rejected.isCompleteForReview, false);
    assert.equal(rejected.headerBadge.label, 'REJEITADO');
    assert.deepEqual(rejected.missingItems, ['Nova foto do verso da Carta']);

    const approved = computeDriverOnboardingProgress({
        document_status: 'APPROVED',
        license_url: 'u1/license_1.pdf',
        id_card_url: 'u1/id_1.pdf',
        vehicle_photo_url: 'u1/veh_1.jpg',
        vehicle_make: 'Toyota',
        vehicle_model: 'Vitz',
        vehicle_plate: 'AAA 111 MC',
        vehicle_color: 'Preto',
    });
    assert.equal(approved.headerBadge.label, 'APROVADO');
});

test('normalizeMozambiquePhoneForWhatsApp and buildWhatsAppNudgeUrl format Mozambican numbers', () => {
    assert.equal(normalizeMozambiquePhoneForWhatsApp('84 123 4567'), '258841234567');
    assert.equal(normalizeMozambiquePhoneForWhatsApp('+258 86 683 8000'), '258866838000');
    assert.equal(normalizeMozambiquePhoneForWhatsApp('00258821234567'), '258821234567');
    assert.equal(normalizeMozambiquePhoneForWhatsApp('123'), null);

    const url = buildWhatsAppNudgeUrl('841234567', 'Stadino', ['Foto da Viatura']);
    assert.ok(url?.startsWith('https://wa.me/258841234567?text='));
    assert.ok(decodeURIComponent(url ?? '').includes('Stadino'));
    assert.ok(decodeURIComponent(url ?? '').includes('Foto da Viatura'));

    const msgMulti = buildDriverNudgeMessage('Jonas', ['BI (frente e verso)', 'Foto da Viatura']);
    assert.ok(msgMulti.includes('BI (frente e verso), Foto da Viatura'));
});

test('isInAppBrowser detects Facebook, Instagram, WhatsApp and TikTok webviews', () => {
    assert.equal(isInAppBrowser('Mozilla/5.0 Instagram 310.0.0.34.111 Android'), true);
    assert.equal(isInAppBrowser('Mozilla/5.0 [FBAN/FBIOS;FBAV/440.0]'), true);
    assert.equal(isInAppBrowser('Mozilla/5.0 WhatsApp/2.24.1'), true);
    assert.equal(isInAppBrowser('Mozilla/5.0 BytedanceWebview TikTok'), true);
    assert.equal(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/121.0.0.0 Mobile Safari/537.36'), false);
    assert.equal(isInAppBrowser(''), false);
});

test('approved drivers missing back sides get non-blocking courteous message and WhatsApp link', () => {
    const missing = getApprovedBackSideMissingItems({
        license_url: 'u1/lic.jpg',
        id_card_url: 'u1/bi.jpg',
    });
    assert.deepEqual(missing, ['Verso da Carta de Condução', 'Verso do BI']);

    const pdfMissing = getApprovedBackSideMissingItems({
        license_url: 'u1/lic.pdf',
        id_card_url: 'u1/bi.jpg',
        id_card_back_url: 'u1/bi_back.jpg',
    });
    assert.deepEqual(pdfMissing, []);

    const msg = buildApprovedBackSideMessage('Balzack', missing);
    assert.ok(msg.includes('Balzack'));
    assert.ok(msg.includes('sem qualquer bloqueio'));
    assert.ok(msg.includes('Verso da Carta de Condução e Verso do BI'));

    const wa = buildApprovedBackSideWhatsAppUrl('+258846810745', 'Balzack', missing);
    assert.ok(wa?.startsWith('https://wa.me/258846810745?text='));
    assert.equal(buildApprovedBackSideWhatsAppUrl('+258846810745', 'Balzack', []), null);
});
