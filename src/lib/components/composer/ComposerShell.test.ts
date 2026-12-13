// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get } from 'svelte/store';

const mocks = vi.hoisted(() => ({
	page: { data: { identities: [], signatures: [], autoSaveInterval: 0 }, url: new URL('http://localhost/inbox') }
}));

vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn() }));
vi.mock('$app/environment', () => ({ browser: true, dev: false, building: false }));

import ComposerShell from './ComposerShell.svelte';
import { closeCompose, openCompose } from '$lib/stores/compose';
import { toasts } from '$lib/stores/toast';

/** A response the test hands back when it chooses. */
function deferred() {
	let resolve!: (r: Response) => void;
	const promise = new Promise<Response>((r) => (resolve = r));
	return { promise, resolve };
}
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const draftBodies = () =>
	fetchMock.mock.calls.filter(([url]) => String(url) === '/api/draft').map(([, init]) => JSON.parse(String(init?.body)));

function attach(container: HTMLElement, name: string) {
	const input = container.querySelector('input[type="file"]') as HTMLInputElement;
	const file = new File(['hello'], name, { type: 'text/plain' });
	Object.defineProperty(input, 'files', { value: [file], configurable: true });
	return fireEvent.change(input);
}

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	toasts.set([]);
});

afterEach(() => {
	cleanup();
	closeCompose();
	vi.unstubAllGlobals();
});

describe('ComposerShell: work that finishes after another message is opened', () => {
	it('does not attach a late upload to the next message', async () => {
		const upload = deferred();
		fetchMock.mockImplementation(async (url) => {
			if (String(url) === '/api/upload') return upload.promise;
			return json({ success: true, draftId: 'd-1' });
		});
		openCompose({ to: 'alice@example.test', subject: 'For Alice' });
		const { container } = render(ComposerShell);
		await attach(container, 'alice-report.txt');
		await waitFor(() => expect(container.textContent).toContain('alice-report.txt'));

		// Reply to someone else while the file is still on its way.
		openCompose({ to: 'bob@example.test', subject: 'For Bob' });
		await tick();
		upload.resolve(json({ blobId: 'blob-1', name: 'alice-report.txt', type: 'text/plain', size: 5 }));

		await waitFor(() =>
			expect(get(toasts).map((t) => t.message).join('\n')).toContain('"alice-report.txt" finished uploading after you left')
		);
		expect(container.textContent).not.toContain('alice-report.txt');
	});

	it('keeps a message with an upload still running as a draft when another is opened', async () => {
		const upload = deferred();
		fetchMock.mockImplementation(async (url) => {
			if (String(url) === '/api/upload') return upload.promise;
			return json({ success: true, draftId: 'd-1' });
		});
		openCompose({ to: 'alice@example.test', subject: 'For Alice' });
		const { container } = render(ComposerShell);
		await attach(container, 'big.pdf');
		await waitFor(() => expect(container.textContent).toContain('big.pdf'));

		openCompose({ to: 'bob@example.test', subject: 'For Bob' });
		await waitFor(() => expect(draftBodies()).toHaveLength(1));
		expect(draftBodies()[0]).toMatchObject({ to: 'alice@example.test', subject: 'For Alice' });
		await waitFor(() =>
			expect(get(toasts).map((t) => t.message).join('\n')).toContain('saved as a draft, without big.pdf')
		);
		upload.resolve(json({ blobId: 'blob-1', name: 'big.pdf', type: 'application/pdf', size: 5 }));
	});
});
