// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PushFailure } from '$lib/notify/push-problem';

vi.mock('$app/environment', () => ({ browser: true, dev: false, building: false }));

import { subscribePush } from './notifications';

const KEY = 'BPbZ0xZ1c2V5LWZvci10ZXN0cy1vbmx5LW5vdC1hLXJlYWwta2V5LWF0LWFsbC1qdXN0LWJ5dGVz';
const subscription = { options: { applicationServerKey: null }, toJSON: () => ({ endpoint: 'https://push.example.test/abc' }) };

let subscribe: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;
let problems: PushFailure[];

/** The browser, as far as subscribing goes: a ready worker, permission granted, a server with a key. */
function browserReady(over: { ready?: Promise<unknown>; brave?: boolean } = {}) {
	subscribe = vi.fn(async () => subscription);
	const reg = { pushManager: { getSubscription: async () => null, subscribe } };
	Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: over.ready ?? Promise.resolve(reg) } });
	Object.defineProperty(window, 'PushManager', { configurable: true, value: class {} });
	vi.stubGlobal('Notification', { permission: 'granted' });
	Object.defineProperty(navigator, 'brave', { configurable: true, value: over.brave ? { isBrave: async () => true } : undefined });
	fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
		init?.method === 'POST' ? new Response('{}', { status: 200 }) : new Response(JSON.stringify({ publicKey: KEY }), { status: 200 })
	);
	vi.stubGlobal('fetch', fetchMock);
}
const refuse = (name: string, message: string) => subscribe.mockRejectedValueOnce(Object.assign(new Error(message), { name }));
const attempt = () => subscribePush({ onProblem: (f) => problems.push(f) });

// Storage of its own, so the test doesn't depend on which localStorage the
// runtime provides (Node 26 ships one that shadows jsdom's).
const stored = new Map<string, string>();
beforeEach(() => {
	problems = [];
	stored.clear();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => stored.get(key) ?? null,
		setItem: (key: string, value: string) => void stored.set(key, value),
		removeItem: (key: string) => void stored.delete(key)
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('subscribePush', () => {
	it('subscribes and registers the device with the server', async () => {
		browserReady();
		expect(await attempt()).toBe(true);
		expect(problems).toEqual([]);
		expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`)).toEqual(['GET /api/push', 'POST /api/push']);
	});

	it('says it was Brave when Brave’s push service refuses, though notifications are allowed', async () => {
		browserReady({ brave: true });
		refuse('AbortError', 'Registration failed - push service error');
		expect(await attempt()).toBe(false);
		expect(problems).toEqual([{ problem: 'push-service', brave: true }]);
		// Nothing was registered with the server.
		expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toEqual([]);
	});

	it('tells a push service refusal elsewhere from permission taken away', async () => {
		browserReady();
		refuse('AbortError', 'Registration failed - push service error');
		expect(await attempt()).toBe(false);
		refuse('NotAllowedError', 'Registration failed - permission denied');
		expect(await attempt()).toBe(false);
		expect(problems).toEqual([{ problem: 'push-service', brave: false }, { problem: 'permission' }]);
	});

	it('names the other causes: no permission, no worker, a server that doesn’t answer', async () => {
		browserReady();
		vi.stubGlobal('Notification', { permission: 'default' });
		expect(await attempt()).toBe(false);

		vi.useFakeTimers();
		browserReady({ ready: new Promise(() => {}) });
		const waiting = attempt();
		await vi.advanceTimersByTimeAsync(3100);
		expect(await waiting).toBe(false);
		vi.useRealTimers();

		browserReady();
		fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 }));
		expect(await attempt()).toBe(false);

		browserReady();
		fetchMock.mockImplementation(async (_url: RequestInfo | URL, init?: RequestInit) =>
			init?.method === 'POST' ? new Response('{}', { status: 500 }) : new Response(JSON.stringify({ publicKey: KEY }), { status: 200 })
		);
		expect(await attempt()).toBe(false);
		expect(problems.map((p) => p.problem)).toEqual(['permission', 'no-worker', 'server', 'server']);
	});

	it('stays quiet when a device switched off here is only being renewed', async () => {
		browserReady();
		localStorage.setItem('zajel:push-this-device', 'off');
		expect(await subscribePush({ auto: true, onProblem: (f) => problems.push(f) })).toBe(false);
		expect(problems).toEqual([]);
		expect(subscribe).not.toHaveBeenCalled();
	});
});
