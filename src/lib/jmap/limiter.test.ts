import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountFetch, accountKey, gateState, LIMIT_TRIES, maxConcurrent, setSleepForTests, withSlot } from './limiter';
import { JMAPClient, JMAPError } from './client';

const limitError = () => new Response(JSON.stringify({ type: 'urn:ietf:params:jmap:error:limit', status: 400, limit: 'maxConcurrentRequests' }), { status: 400 });
const ok = () => new Response(JSON.stringify({ methodResponses: [['Core/echo', {}, '0']], sessionState: 's' }), { status: 200 });

beforeEach(() => setSleepForTests(async () => {}));
afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

/** A stand-in mail server that counts requests in flight and refuses any over `limit`, as Stalwart does. */
function server(limit: number, delayMs = 5) {
	let inFlight = 0;
	const seen = { peak: 0, refused: 0, served: 0 };
	const fetchMock = vi.fn(async () => {
		inFlight++;
		try {
			seen.peak = Math.max(seen.peak, inFlight);
			if (inFlight > limit) {
				seen.refused++;
				return limitError();
			}
			await new Promise((r) => setTimeout(r, delayMs));
			seen.served++;
			return ok();
		} finally {
			inFlight--;
		}
	});
	vi.stubGlobal('fetch', fetchMock);
	return { seen, fetchMock };
}

describe('requests to the mail server, per account', () => {
	it('never has more than the limit open at once, however many are asked for', async () => {
		const { seen } = server(4);
		const client = new JMAPClient('https://mail.test/jmap/', 'Basic a');
		await Promise.all(Array.from({ length: 20 }, () => client.request([['Core/echo', {}, '0']])));
		expect(seen.peak).toBe(4);
		expect(seen.refused).toBe(0);
		expect(seen.served).toBe(20);
		expect(gateState(accountKey('https://mail.test/jmap/', 'Basic a'))).toEqual({ active: 0, waiting: 0 });
	});

	it('lets two accounts run side by side', async () => {
		const { seen } = server(8);
		const a = new JMAPClient('https://mail.test/jmap/', 'Basic a');
		const b = new JMAPClient('https://mail.test/jmap/', 'Basic b');
		await Promise.all([...Array.from({ length: 6 }, () => a.request([])), ...Array.from({ length: 6 }, () => b.request([]))]);
		expect(seen.peak).toBe(8);
	});

	it('tries again when the server is over its limit anyway (another app using the account)', async () => {
		const fetchMock = vi.fn().mockResolvedValueOnce(limitError()).mockResolvedValueOnce(new Response('', { status: 429 })).mockResolvedValueOnce(ok());
		vi.stubGlobal('fetch', fetchMock);
		const client = new JMAPClient('https://mail.test/jmap/', 'Basic a');
		await expect(client.request([['Core/echo', {}, '0']])).resolves.toMatchObject({ sessionState: 's' });
		expect(fetchMock).toHaveBeenCalledTimes(3);
		// The same request each time.
		expect(fetchMock.mock.calls[2][1].body).toBe(fetchMock.mock.calls[0][1].body);
	});

	it('gives up after a few tries, with the server’s answer', async () => {
		const fetchMock = vi.fn(async () => limitError());
		vi.stubGlobal('fetch', fetchMock);
		const client = new JMAPClient('https://mail.test/jmap/', 'Basic a');
		await expect(client.request([])).rejects.toBeInstanceOf(JMAPError);
		expect(fetchMock).toHaveBeenCalledTimes(LIMIT_TRIES);
	});

	it('does not repeat a request refused for any other reason', async () => {
		const fetchMock = vi.fn(async () => new Response(JSON.stringify({ type: 'urn:ietf:params:jmap:error:notRequest' }), { status: 400 }));
		vi.stubGlobal('fetch', fetchMock);
		await expect(new JMAPClient('https://mail.test/jmap/', 'Basic a').request([])).rejects.toBeInstanceOf(JMAPError);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('frees the slot when a request fails to arrive', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
		const key = accountKey('https://mail.test/jmap/', 'Basic a');
		await expect(accountFetch(key, 'https://mail.test/jmap/', () => ({}))).rejects.toThrow('fetch failed');
		expect(gateState(key)).toEqual({ active: 0, waiting: 0 });
	});

	it('keeps the waiting ones in order', async () => {
		vi.stubEnv('JMAP_MAX_CONCURRENT', '1');
		expect(maxConcurrent()).toBe(1);
		const order: number[] = [];
		await Promise.all([1, 2, 3, 4].map((n) => withSlot('k', async () => { order.push(n); await new Promise((r) => setTimeout(r, 2)); })));
		expect(order).toEqual([1, 2, 3, 4]);
	});
});
