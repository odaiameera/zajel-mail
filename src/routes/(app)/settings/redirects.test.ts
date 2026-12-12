import { describe, expect, it } from 'vitest';
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { load } from './[legacy]/+page.server';

/** Where an old settings address sends the browser, and how. */
async function whereTo(legacy: string): Promise<{ status: number; location: string }> {
	try {
		await load({ params: { legacy } } as never);
	} catch (thrown) {
		if (isRedirect(thrown)) return { status: thrown.status, location: thrown.location };
		throw thrown;
	}
	throw new Error('no redirect');
}

describe('settings pages that moved', () => {
	it('send Folders and Labels to Folders & labels, for good', async () => {
		for (const name of ['folders', 'labels']) {
			expect(await whereTo(name)).toEqual({ status: 308, location: '/settings/folders-labels' });
		}
	});

	it('sends Filters & Rules to the list of all rules on Folders & labels, for good', async () => {
		expect(await whereTo('rules')).toEqual({ status: 308, location: '/settings/folders-labels#rules' });
	});

	it('sends Jev to Inbox tabs, for good', async () => {
		expect(await whereTo('jev')).toEqual({ status: 308, location: '/settings/inbox-tabs' });
	});

	it('sends the pages folded into others to where their settings are now, for good', async () => {
		const moved: [string, string][] = [
			['account', '/settings/accounts'],
			['signatures', '/settings/messages/signatures'],
			['composer', '/settings/messages#composer'],
			['auto-reply', '/settings/messages/out-of-office'],
			['search', '/settings/assistant#search'],
			['agent', '/settings/assistant'],
			['mail', '/settings/messages'],
			['import-export', '/settings/backup'],
			['advanced', '/settings/backup'],
			['reset', '/settings/backup#reset']
		];
		for (const [name, location] of moved) {
			expect(await whereTo(name)).toEqual({ status: 308, location });
		}
	});

	it('is not found for a name that never was a settings page', async () => {
		for (const name of ['nothing', 'constructor', '__proto__']) {
			let thrown: unknown;
			try {
				await load({ params: { legacy: name } } as never);
			} catch (e) {
				thrown = e;
			}
			expect(isHttpError(thrown) && thrown.status).toBe(404);
		}
	});
});
