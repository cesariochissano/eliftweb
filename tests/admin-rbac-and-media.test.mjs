import assert from 'node:assert/strict';
import test from 'node:test';
import {
    computeSquareCropGeometry,
    detectFileExtension,
    isSupportedDocumentFile,
    normalizeRotationDeg,
} from '../src/lib/image-processing.ts';
import {
    buildFallbackAdminAccessFromRole,
    normalizeAdminPermissions,
    resolveFirstAllowedAdminRoute,
    resolveHasAdminPermission,
    validateAdminInviteInput,
} from '../src/services/admin-rbac-core.ts';
import { extractStoragePathFromDocumentUrl } from '../src/services/fleet-core.ts';

test('image crop geometry covers viewport and clamps drag offsets cleanly', () => {
    assert.equal(normalizeRotationDeg(450), 90);
    assert.equal(normalizeRotationDeg(-90), 270);

    // Wide landscape 2000x1000 inside 200px square -> cover baseScale = 200/1000 = 0.2 -> width 400px
    const landscape = computeSquareCropGeometry({
        imageWidth: 2000,
        imageHeight: 1000,
        viewportSize: 200,
        zoom: 1,
        offsetX: 500,
        offsetY: 500,
        rotationDeg: 0,
    });
    assert.equal(landscape.baseScale, 0.2);
    assert.equal(landscape.maxOffsetX, 100);
    assert.equal(landscape.maxOffsetY, 0);
    assert.equal(landscape.clampedOffsetX, 100);
    assert.equal(landscape.clampedOffsetY, 0);

    // Rotated 90 deg swaps effective dimensions -> maxOffsetX becomes 0, maxOffsetY becomes 100
    const rotated = computeSquareCropGeometry({
        imageWidth: 2000,
        imageHeight: 1000,
        viewportSize: 200,
        zoom: 1,
        offsetX: 40,
        offsetY: -80,
        rotationDeg: 90,
    });
    assert.equal(rotated.effectiveWidth, 1000);
    assert.equal(rotated.effectiveHeight, 2000);
    assert.equal(rotated.clampedOffsetX, 0);
    assert.equal(rotated.clampedOffsetY, -80);
});

test('document file detection supports high-res mobile photos and PDFs while extracting storage paths', () => {
    assert.equal(detectFileExtension('carta.HEIC', ''), 'heic');
    assert.equal(detectFileExtension('blob', 'image/webp'), 'webp');
    assert.equal(isSupportedDocumentFile({ name: 'IMG_2026.HEIC', type: '' }), 'image');
    assert.equal(isSupportedDocumentFile({ name: 'BI.PDF', type: 'application/pdf' }), 'pdf');
    assert.equal(isSupportedDocumentFile({ name: 'payload.exe', type: 'application/octet-stream' }), null);

    assert.equal(
        extractStoragePathFromDocumentUrl('124b3ba9/license_123.jpg'),
        '124b3ba9/license_123.jpg'
    );
    assert.equal(
        extractStoragePathFromDocumentUrl(
            'https://iovbmppknhispxpzifby.supabase.co/storage/v1/object/public/documents/124b3ba9/license_123.jpg'
        ),
        '124b3ba9/license_123.jpg'
    );
});

test('admin RBAC helpers enforce hierarchy, module scopes, suspension, and invite validation', () => {
    assert.deepEqual(normalizeAdminPermissions(['verifications'], 'SUPER_ADMIN'), ['*']);
    assert.deepEqual(
        normalizeAdminPermissions(['verifications', 'team', 'unknown', 'verifications'], 'MANAGER'),
        ['verifications']
    );

    const superAccess = buildFallbackAdminAccessFromRole('SUPER_ADMIN');
    assert.equal(resolveHasAdminPermission(superAccess, 'financials'), true);
    assert.equal(resolveHasAdminPermission(superAccess, 'team'), true);
    assert.equal(resolveFirstAllowedAdminRoute(superAccess), '/admin');

    const verifierAccess = {
        isAdmin: true,
        tier: 'MANAGER',
        accessPreset: 'VERIFIER',
        permissions: ['verifications', 'maps'],
        isActive: true,
    };
    assert.equal(resolveHasAdminPermission(verifierAccess, 'verifications'), true);
    assert.equal(resolveHasAdminPermission(verifierAccess, 'financials'), false);
    assert.equal(resolveHasAdminPermission(verifierAccess, 'team'), false);
    assert.equal(resolveFirstAllowedAdminRoute(verifierAccess), '/admin/verifications');

    const suspendedAccess = { ...verifierAccess, isActive: false };
    assert.equal(resolveHasAdminPermission(suspendedAccess, 'verifications'), false);
    assert.equal(resolveFirstAllowedAdminRoute(suspendedAccess), '/home');

    assert.match(validateAdminInviteInput({ email: '', phone: '', tier: 'MANAGER', permissions: ['verifications'] }) ?? '', /e-mail ou número/);
    assert.match(validateAdminInviteInput({ email: 'invalido', tier: 'MANAGER', permissions: ['verifications'] }) ?? '', /inválido/);
    assert.match(validateAdminInviteInput({ email: 'gestor@elift.co.mz', tier: 'MANAGER', permissions: [] }) ?? '', /pelo menos um módulo/);
    assert.equal(
        validateAdminInviteInput({
            email: 'gestor@elift.co.mz',
            phone: '+258841234567',
            tier: 'MANAGER',
            permissions: ['verifications'],
        }),
        null
    );
});
