import { describe, expect, it } from 'vitest';
import { b64url, encryptPushPayload, generateVapidKeys, isAllowedPushEndpoint, isGoneStatus, pushMessage, pushUrl, shouldPush, unb64url, vapidAuthorization } from './web-push';

const enc = new TextEncoder();
async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, len: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };

/** Plays the phone's side: decrypts what the server sent. */
async function fakeDevice() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const uaPublic = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const target = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: b64url(uaPublic), auth: b64url(auth) };
  async function decrypt(body: Uint8Array) {
    const salt = body.slice(0, 16); const rs = new DataView(body.buffer, body.byteOffset).getUint32(16); const idlen = body[20]!;
    const asPublic = body.slice(21, 21 + idlen); const cipher = body.slice(21 + idlen);
    const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, pair.privateKey, 256));
    const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
    const cek = await hkdf(salt, ikm, cat(enc.encode('Content-Encoding: aes128gcm\0')), 16);
    const nonce = await hkdf(salt, ikm, cat(enc.encode('Content-Encoding: nonce\0')), 12);
    const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher));
    return { rs, idlen, delimiter: plain[plain.length - 1], text: new TextDecoder().decode(plain.slice(0, -1)) };
  }
  return { target, decrypt };
}

describe('web push encryption', () => {
  it('a subscribed device can decrypt the message exactly', async () => {
    const device = await fakeDevice();
    const message = JSON.stringify({ title: 'New lead assigned', body: 'राहुल — Funding Programme' });
    const out = await device.decrypt(await encryptPushPayload(device.target, message));
    expect(out).toEqual({ rs: 4096, idlen: 65, delimiter: 2, text: message });
  });
  it('refuses broken subscription keys', async () => {
    await expect(encryptPushPayload({ endpoint: 'https://fcm.googleapis.com/x', p256dh: 'abc', auth: 'abc' }, 'x')).rejects.toThrow('Invalid push subscription keys');
  });
});

describe('VAPID signature', () => {
  it('signs a 12-hour token for the push service origin that the public key verifies', async () => {
    const keys = await generateVapidKeys();
    expect(unb64url(keys.publicKey).length).toBe(65);
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 'https://riloyd.in', 1_000_000);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
    expect(m[4]).toBe(keys.publicKey);
    expect(JSON.parse(new TextDecoder().decode(unb64url(m[2]!)))).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_000_000 + 43_200, sub: 'https://riloyd.in' });
    const pub = await crypto.subtle.importKey('raw', unb64url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64url(m[3]!), enc.encode(`${m[1]}.${m[2]}`))).toBe(true);
  });
});

describe('push rules', () => {
  it('"urgent only" devices get alerts and errors, not ordinary items', () => {
    expect(shouldPush('urgent', 'alert')).toBe(true);
    expect(shouldPush('urgent', 'error')).toBe(true);
    expect(shouldPush('urgent', 'action')).toBe(false);
    expect(shouldPush('all', 'action')).toBe(true);
  });
  it('only real browser push services are accepted', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(isAllowedPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true);
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://evil.example.com/fcm.googleapis.com')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.com/x')).toBe(false);
  });
  it('opens same-site paths directly, everything else through sign-in', () => {
    expect(pushUrl('/crm#inbox')).toBe('/crm#inbox');
    expect(pushUrl('request:123')).toBe('/login');
    expect(pushUrl('//evil.com')).toBe('/login');
    expect(pushUrl('inbox')).toBe('/login');
  });
  it('builds the message from the bell notification', () => {
    expect(pushMessage({ id: 'n1', kind: 'alert', title: 'Urgent ticket', body: '', link: '/support-desk' })).toEqual({ title: 'Urgent ticket', body: '', url: '/support-desk', tag: 'n1', urgent: true });
    expect(pushMessage({ id: 'n2', kind: 'action', title: 'x'.repeat(200), body: '', link: '' }).title).toHaveLength(120);
  });
  it('404 and 410 mean the device unsubscribed', () => {
    expect(isGoneStatus(410)).toBe(true); expect(isGoneStatus(404)).toBe(true); expect(isGoneStatus(429)).toBe(false);
  });
});
