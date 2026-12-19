const textEncoder = new TextEncoder();

export function base64UrlEncode(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(input: string): Uint8Array<ArrayBuffer> {
    const clean = input.trim().replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (clean.length % 4)) % 4;
    const padded = clean + '='.repeat(padLen);
    const binary = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) {
        out[i] = binary.charCodeAt(i);
    }
    return out;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const totalLength = parts.reduce((sum, p) => sum + p.length, 0);
    const merged = new Uint8Array(new ArrayBuffer(totalLength));
    let offset = 0;
    for (const part of parts) {
        merged.set(part, offset);
        offset += part.length;
    }
    return merged;
}

async function hmacSha256(keyBytes: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
    const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyBytes,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', cryptoKey, data);
    return new Uint8Array(sig as ArrayBuffer);
}

async function hkdfExpand(
    prk: Uint8Array<ArrayBuffer>,
    info: Uint8Array<ArrayBuffer>,
    length: number
): Promise<Uint8Array<ArrayBuffer>> {
    const input = concatBytes(info, new Uint8Array([1]));
    const block = await hmacSha256(prk, input);
    return block.slice(0, length);
}

export async function createVapidAuthorizationHeader(params: {
    endpoint: string;
    subject: string;
    vapidPublicKey: string;
    vapidPrivateKey: string;
    nowSec?: number;
}): Promise<string> {
    const origin = new URL(params.endpoint).origin;
    const now = params.nowSec ?? Math.floor(Date.now() / 1000);

    const pubBytes = base64UrlDecode(params.vapidPublicKey);
    if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
        throw new Error('Invalid VAPID_PUBLIC_KEY format (expected 65-byte uncompressed P-256 key)');
    }
    const privBytes = base64UrlDecode(params.vapidPrivateKey);
    if (privBytes.length !== 32) {
        throw new Error('Invalid VAPID_PRIVATE_KEY format (expected 32-byte raw P-256 key)');
    }

    const jwk: JsonWebKey = {
        kty: 'EC',
        crv: 'P-256',
        x: base64UrlEncode(pubBytes.slice(1, 33)),
        y: base64UrlEncode(pubBytes.slice(33, 65)),
        d: base64UrlEncode(privBytes),
        ext: true,
    };

    const signingKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign']
    );

    const header = base64UrlEncode(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const claims = base64UrlEncode(
        textEncoder.encode(
            JSON.stringify({
                aud: origin,
                exp: now + 12 * 3600,
                sub: params.subject,
            })
        )
    );
    const unsignedToken = `${header}.${claims}`;
    const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        signingKey,
        textEncoder.encode(unsignedToken)
    );

    const jwt = `${unsignedToken}.${base64UrlEncode(new Uint8Array(signature as ArrayBuffer))}`;
    return `vapid t=${jwt}, k=${params.vapidPublicKey.trim()}`;
}

export async function encryptWebPushPayloadAes128Gcm(params: {
    payloadJson: string;
    p256dh: string;
    auth: string;
}): Promise<Uint8Array<ArrayBuffer>> {
    const uaPublicBytes = base64UrlDecode(params.p256dh);
    if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
        throw new Error('Invalid subscriber p256dh public key');
    }
    const authSecret = base64UrlDecode(params.auth);
    if (authSecret.length < 16) {
        throw new Error('Invalid subscriber auth secret');
    }

    const uaPublicKey = await crypto.subtle.importKey(
        'raw',
        uaPublicBytes,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        []
    );

    const ephemeralPair = await crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits']
    );

    const asPublicRaw = new Uint8Array(
        (await crypto.subtle.exportKey('raw', ephemeralPair.publicKey)) as ArrayBuffer
    );

    const sharedSecret = new Uint8Array(
        (await crypto.subtle.deriveBits(
            { name: 'ECDH', public: uaPublicKey },
            ephemeralPair.privateKey,
            256
        )) as ArrayBuffer
    );

    const prkKey = await hmacSha256(authSecret, sharedSecret);
    const keyInfo = concatBytes(textEncoder.encode('WebPush: info\x00'), uaPublicBytes, asPublicRaw);
    const ikm = await hkdfExpand(prkKey, keyInfo, 32);

    const salt = new Uint8Array(new ArrayBuffer(16));
    crypto.getRandomValues(salt);

    const prk = await hmacSha256(salt, ikm);
    const cek = await hkdfExpand(prk, textEncoder.encode('Content-Encoding: aes128gcm\x00'), 16);
    const nonce = await hkdfExpand(prk, textEncoder.encode('Content-Encoding: nonce\x00'), 12);

    const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
    const plaintext = concatBytes(textEncoder.encode(params.payloadJson), new Uint8Array([2]));
    const ciphertext = new Uint8Array(
        (await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext)) as ArrayBuffer
    );

    const header = new Uint8Array(new ArrayBuffer(21));
    header.set(salt, 0);
    const view = new DataView(header.buffer);
    view.setUint32(16, 4096, false);
    header[20] = asPublicRaw.length;

    return concatBytes(header, asPublicRaw, ciphertext);
}
