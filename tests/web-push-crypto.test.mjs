import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
    base64UrlDecode,
    base64UrlEncode,
    concatBytes,
    createVapidAuthorizationHeader,
    encryptWebPushPayloadAes128Gcm,
} from '../supabase/functions/send-push/webpush-rfc8291.ts';

test('createVapidAuthorizationHeader signs valid ES256 JWT matching public key', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pubJwk = publicKey.export({ format: 'jwk' });
    const privJwk = privateKey.export({ format: 'jwk' });

    const pubRaw = Buffer.concat([
        Buffer.from([0x04]),
        Buffer.from(pubJwk.x, 'base64url'),
        Buffer.from(pubJwk.y, 'base64url'),
    ]).toString('base64url');
    const privRaw = Buffer.from(privJwk.d, 'base64url').toString('base64url');

    const authHeader = await createVapidAuthorizationHeader({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
        subject: 'mailto:suporte@elift.app',
        vapidPublicKey: pubRaw,
        vapidPrivateKey: privRaw,
        nowSec: 1790000000,
    });

    assert.match(authHeader, /^vapid t=[^,]+, k=/);
    const token = authHeader.slice('vapid t='.length, authHeader.indexOf(', k='));
    const [hdr, payload, sigB64] = token.split('.');

    const decodedClaims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    assert.equal(decodedClaims.aud, 'https://fcm.googleapis.com');
    assert.equal(decodedClaims.sub, 'mailto:suporte@elift.app');
    assert.equal(decodedClaims.exp, 1790000000 + 12 * 3600);

    const verified = crypto.verify(
        'sha256',
        Buffer.from(`${hdr}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(sigB64, 'base64url')
    );
    assert.equal(verified, true);
});

test('encryptWebPushPayloadAes128Gcm round-trips cleanly using RFC 8291 ECDH/HKDF decryption', async () => {
    const subscriberKeys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const subPubJwk = subscriberKeys.publicKey.export({ format: 'jwk' });
    const uaPubRaw = Buffer.concat([
        Buffer.from([0x04]),
        Buffer.from(subPubJwk.x, 'base64url'),
        Buffer.from(subPubJwk.y, 'base64url'),
    ]);
    const authSecret = crypto.randomBytes(16);

    const message = JSON.stringify({
        title: 'Motorista chegou!',
        body: 'Confira o código PIN 4821 no embarque.',
        url: '/home',
        tag: 'elift-trip-1',
    });

    const record = await encryptWebPushPayloadAes128Gcm({
        payloadJson: message,
        p256dh: base64UrlEncode(uaPubRaw),
        auth: base64UrlEncode(authSecret),
    });

    // Parse RFC 8188 / RFC 8291 record: salt(16) || rs(4) || idlen(1=65) || asPub(65) || ciphertext
    const buf = Buffer.from(record);
    const salt = buf.subarray(0, 16);
    const rs = buf.readUInt32BE(16);
    const idLen = buf[20];
    assert.equal(rs, 4096);
    assert.equal(idLen, 65);
    const asPubRaw = buf.subarray(21, 86);
    const ciphertextWithTag = buf.subarray(86);

    const asPubKey = crypto.createPublicKey({
        key: {
            kty: 'EC',
            crv: 'P-256',
            x: asPubRaw.subarray(1, 33).toString('base64url'),
            y: asPubRaw.subarray(33, 65).toString('base64url'),
        },
        format: 'jwk',
    });

    const sharedSecret = crypto.diffieHellman({
        privateKey: subscriberKeys.privateKey,
        publicKey: asPubKey,
    });

    const keyInfo = Buffer.concat([Buffer.from('WebPush: info\x00', 'utf8'), uaPubRaw, asPubRaw]);
    const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));

    const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\x00', 'utf8'), 16));
    const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\x00', 'utf8'), 12));

    const ciphertext = ciphertextWithTag.subarray(0, ciphertextWithTag.length - 16);
    const authTag = ciphertextWithTag.subarray(ciphertextWithTag.length - 16);
    const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
    decipher.setAuthTag(authTag);
    const decryptedPadded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

    // Final RFC 8188 record delimiter byte must be 0x02
    assert.equal(decryptedPadded[decryptedPadded.length - 1], 0x02);
    const decryptedText = decryptedPadded.subarray(0, decryptedPadded.length - 1).toString('utf8');
    assert.equal(decryptedText, message);

    // Sanity check base64UrlDecode/concatBytes helpers
    assert.deepEqual(concatBytes(base64UrlDecode('AQID')), new Uint8Array([1, 2, 3]));
});
