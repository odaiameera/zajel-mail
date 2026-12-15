import { browser } from '$app/environment';
import type { PushFailure } from '$lib/notify/push-problem';

/**
 * System notifications from the browser side.
 *
 * Mobile browsers have no `new Notification()`: Chrome on Android throws,
 * and Safari on iOS only has the Notification API at all in a Home Screen
 * app, where it shows notifications through the service worker. So every
 * notification goes through the service worker registration, with the
 * constructor only as a fallback for a desktop browser without one.
 *
 * Push (a subscription per device, see /api/push) is what reaches a phone
 * while the app is closed; this module subscribes and unsubscribes it.
 */

export type NotifySupport = 'supported' | 'needs-home-screen' | 'unsupported';

function isIos(): boolean {
	return (
		/iPad|iPhone|iPod/.test(navigator.userAgent) ||
		// iPadOS asks for desktop sites and reports itself as a Mac.
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
	);
}

function isStandalone(): boolean {
	return (
		window.matchMedia?.('(display-mode: standalone)').matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true
	);
}

export function notificationSupport(): NotifySupport {
	if (!browser) return 'unsupported';
	if (typeof Notification !== 'undefined') return 'supported';
	return isIos() && !isStandalone() ? 'needs-home-screen' : 'unsupported';
}

export function canNotify(): boolean {
	return typeof Notification !== 'undefined' && Notification.permission === 'granted';
}

function pushAvailable(): boolean {
	return browser && 'serviceWorker' in navigator && 'PushManager' in window;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
	if (!browser || !('serviceWorker' in navigator)) return null;
	// `ready` never settles without a worker (dev without one, or blocked).
	const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000));
	return Promise.race([navigator.serviceWorker.ready, timeout]);
}

export async function showNotification(
	title: string,
	options: { body?: string; tag?: string; url?: string } = {}
): Promise<void> {
	if (!canNotify()) return;
	const { url, ...rest } = options;
	const reg = await registration();
	if (reg) {
		try {
			await reg.showNotification(title, { ...rest, icon: '/icon-192.png', data: { url: url ?? '/inbox' } });
			return;
		} catch {
			// Fall through to the constructor.
		}
	}
	try {
		new Notification(title, rest);
	} catch {
		// No way to show one here.
	}
}

/** This device's push subscription, if it has one. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
	if (!pushAvailable()) return null;
	const reg = await registration();
	return (await reg?.pushManager.getSubscription()) ?? null;
}

/**
 * Whether this device wants push at all. Kept on the device, because it is
 * the device's own choice: the account-wide switch lives in the preferences,
 * and a phone turned off in Settings → Notifications has to stay off when
 * the app next opens there, rather than subscribing itself again.
 */
const PUSH_HERE_KEY = 'zajel:push-this-device';

export function pushWantedHere(): boolean {
	try {
		return localStorage.getItem(PUSH_HERE_KEY) !== 'off';
	} catch {
		return true;
	}
}

export function setPushWantedHere(wanted: boolean): void {
	try {
		if (wanted) localStorage.removeItem(PUSH_HERE_KEY);
		else localStorage.setItem(PUSH_HERE_KEY, 'off');
	} catch {
		// Storage blocked: the choice holds for this page load.
	}
}

/** Brave says so itself; nothing else has `navigator.brave`. */
async function isBrave(): Promise<boolean> {
	const brave = (navigator as Navigator & { brave?: { isBrave?: () => Promise<boolean> } }).brave;
	try {
		return (await brave?.isBrave?.()) === true;
	} catch {
		return false;
	}
}

/**
 * Subscribe this device (or refresh its subscription with the server).
 * Needs notification permission already granted. Returns false when push
 * isn't available here; notifications then only show while the app is open.
 * `auto` is the layout renewing on load: it respects the device's own
 * switch, so a device turned off here is never subscribed again by a visit.
 *
 * `onProblem` hears why it failed, for the page that has to say so (see
 * pushProblemText). The commonest surprise is Brave, whose push service is
 * off until the person turns it on, whatever the site is allowed.
 */
export async function subscribePush(opts: { auto?: boolean; onProblem?: (failure: PushFailure) => void } = {}): Promise<boolean> {
	const fail = (failure: PushFailure) => {
		opts.onProblem?.(failure);
		return false;
	};
	if (!pushAvailable()) return fail({ problem: 'unavailable' });
	if (!canNotify()) return fail({ problem: 'permission' });
	if (opts.auto && !pushWantedHere()) return false;
	const reg = await registration();
	if (!reg) return fail({ problem: 'no-worker' });
	const keyRes = await fetch('/api/push').catch(() => null);
	if (!keyRes?.ok) return fail({ problem: 'server' });
	const { publicKey } = (await keyRes.json()) as { publicKey: string };

	let sub = await reg.pushManager.getSubscription();
	// A subscription made with another server key (the key was replaced)
	// can't receive anything any more.
	if (sub) {
		const current = sub.options.applicationServerKey;
		if (current && base64Url(current) !== publicKey) {
			await sub.unsubscribe().catch(() => {});
			sub = null;
		}
	}
	try {
		sub ??= await reg.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: fromBase64Url(publicKey)
		});
	} catch (err) {
		// The browser's own refusal. "NotAllowedError" is permission taken
		// away meanwhile; anything else is its push service (in Chromium,
		// "AbortError: Registration failed - push service error").
		if ((err as { name?: string } | null)?.name === 'NotAllowedError') return fail({ problem: 'permission' });
		return fail({ problem: 'push-service', brave: await isBrave() });
	}

	const res = await fetch('/api/push', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(sub.toJSON())
	}).catch(() => null);
	return res?.ok ? true : fail({ problem: 'server' });
}

export async function unsubscribePush(): Promise<void> {
	const sub = await currentPushSubscription().catch(() => null);
	if (!sub) return;
	await fetch('/api/push', {
		method: 'DELETE',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ endpoint: sub.endpoint })
	}).catch(() => {});
	await sub.unsubscribe().catch(() => {});
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
	const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

function base64Url(buffer: ArrayBuffer): string {
	let binary = '';
	for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
