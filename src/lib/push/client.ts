// Browser side of phone notifications: register the notifications-only worker and keep this device's subscription saved.
import { unb64url } from './web-push';

export const PUSH_WORKER = '/push-sw.js';
export const PUSH_SCOPE = '/push-sw/';
export type PushEnv = 'ok' | 'iframe' | 'ios-install' | 'unsupported';

function isIos() { return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1); }
function standalone() { return window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && (navigator as { standalone?: boolean }).standalone === true); }

export function pushEnvironment(): PushEnv {
  if (typeof window === 'undefined') return 'unsupported';
  if (window.top !== window.self) return 'iframe';
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!ok) return isIos() && !standalone() ? 'ios-install' : 'unsupported';
  return 'ok';
}

function activated(reg: ServiceWorkerRegistration): Promise<void> {
  if (reg.active) return Promise.resolve();
  const w = reg.installing ?? reg.waiting;
  if (!w) return Promise.resolve();
  return new Promise((resolve, reject) => {
    w.addEventListener('statechange', () => {
      if (w.state === 'activated') resolve();
      else if (w.state === 'redundant') reject(new Error('Notification helper could not start.'));
    });
  });
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(PUSH_SCOPE);
  return reg ? reg.pushManager.getSubscription() : null;
}

function sameKey(sub: PushSubscription, publicKey: string) {
  const k = sub.options.applicationServerKey; if (!k) return false;
  const a = new Uint8Array(k); const b = unb64url(publicKey);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export type SavedSub = { endpoint: string; p256dh: string; auth: string };
/** Subscribes (or re-subscribes when the site key changed) and returns what the server must store. */
export async function subscribeDevice(publicKey: string): Promise<SavedSub> {
  const reg = await navigator.serviceWorker.register(PUSH_WORKER, { scope: PUSH_SCOPE });
  await activated(reg);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, publicKey)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64url(publicKey) });
  const json = sub.toJSON();
  const p256dh = json.keys?.['p256dh']; const auth = json.keys?.['auth'];
  if (!json.endpoint || !p256dh || !auth) throw new Error('This browser returned an incomplete subscription.');
  return { endpoint: json.endpoint, p256dh, auth };
}
