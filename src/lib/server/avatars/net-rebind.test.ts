import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * DNS rebinding against a real socket: the name answers the up-front check
 * with a public address and the connection's look-up a moment later with
 * 127.0.0.1, where a server is listening.
 */
const mocks = vi.hoisted(() => ({
	check: vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]),
	connect: vi.fn()
}));
vi.mock('node:dns/promises', () => ({ lookup: mocks.check }));
vi.mock('node:dns', async (importOriginal) => {
	const real = await importOriginal<typeof import('node:dns')>();
	return { ...real, lookup: mocks.connect };
});

import { safeFetchResponse, type FetchFailure } from './net';

let server: Server;
let hits = 0;
let port = 0;

beforeAll(async () => {
	server = createServer((_req, res) => {
		hits++;
		res.end('internal');
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('safeFetchResponse and DNS rebinding', () => {
	it('never connects to a private address the name switched to after the check', async () => {
		mocks.connect.mockImplementation((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
			const answer = [{ address: '127.0.0.1', family: 4 }];
			if (options.all) callback(null, answer);
			else callback(null, '127.0.0.1', 4);
		});
		let failure: FetchFailure | null = null;
		const res = await safeFetchResponse(`http://rebind.example:${port}/rebound`, {
			allowHttp: true,
			onFailure: (f) => (failure = f)
		});
		expect(res).toBeNull();
		expect(failure).toBe('blocked');
		expect(mocks.check).toHaveBeenCalled();
		expect(mocks.connect).toHaveBeenCalled();
		expect(hits).toBe(0);
	});
});
