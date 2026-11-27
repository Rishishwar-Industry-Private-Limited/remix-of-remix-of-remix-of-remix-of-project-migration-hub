// Standard Web Push (RFC 8030 / 8291 aes128gcm / 8292 VAPID) using only Web Crypto, so the same code
// runs on Cloudflare Workers, Node and Vercel without a third-party push account.
const enc = new TextEncoder();

export type PushLevel = 'all' | 'urgent';
export type VapidKeys = { publicKey: string; privateJwk: JsonWebKey };
export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushMessage = { title: string; body: string; url: string; tag: string; urgent: boolean };

/** Notifications older than this are closed without a push: they would arrive too late to help. */
export const PUSH_MAX_AGE_MINUTES = 30;
/** Bell kinds that count as urgent (ring in the app, "urgent only" devices still get them). */
export const URGENT_KINDS: readonly string[] = ['alert', 'error'];
/** Push services browsers actually use; anything else is refused so the server never posts to arbitrary hosts. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const b = new Uint8Array(bytes); let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64url(s: string): Uint8Array<ArrayBuffer> {
  const p = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(p + '='.repeat((4 - (p.length % 4)) % 4)), c => c.charCodeAt(0));
}
function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}
function bytes(text: string): Uint8Array<ArrayBuffer> { return concat(enc.encode(text)); }

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.username && !u.password && PUSH_HOSTS.some(r => r.test(u.hostname.toLowerCase()));
  } catch { return false; }
}
export function shouldPush(level: string, kind: string): boolean {
  return level === 'urgent' ? URGENT_KINDS.includes(kind) : true;
}
/** Bell links are '/path#hash', 'request:<id>' or a dashboard section key; only same-site paths open directly. */
export function pushUrl(link: string): string {
  return link.startsWith('/') && !link.startsWith('//') ? link : '/login';
}
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export function pushMessage(n: { id: string; kind: string; title: string; body: string; link: string }): PushMessage {
  return { title: clip(n.title || 'RILOYD', 120), body: clip(n.body || '', 300), url: pushUrl(n.link || ''), tag: n.id, urgent: URGENT_KINDS.includes(n.kind) };
}
/** The push service says this device unsubscribed: the saved subscription must be deleted. */
export function isGoneStatus(status: number): boolean { return status === 404 || status === 410; }

export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const { key_ops: _ops, ext: _ext, ...privateJwk } = jwk;
  return { publicKey: b64url(raw), privateJwk };
}

/** `Authorization` header value proving the sender owns the VAPID key the device subscribed with. */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64url(bytes(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(bytes(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSec + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64url(sig)}, k=${keys.publicKey}`;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Encrypts one message for one device (single aes128gcm record). */
export async function encryptPushPayload(target: PushTarget, plaintext: string): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = unb64url(target.p256dh); const authSecret = unb64url(target.auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error('Invalid push subscription keys');
  const server = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', server.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, server.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(bytes('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, bytes('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, bytes('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(bytes(plaintext), new Uint8Array([2]))));
  const header = new Uint8Array(86);
  header.set(salt, 0); new DataView(header.buffer).setUint32(16, 4096); header[20] = 65; header.set(asPublic, 21);
  return concat(header, cipher);
}
