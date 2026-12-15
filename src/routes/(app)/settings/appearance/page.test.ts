// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';

const mocks = vi.hoisted(() => ({
	invalidateAll: vi.fn(async () => {}),
	goto: vi.fn(async () => {}),
	leaveGuard: null as
		| ((navigation: { willUnload: boolean; cancel: () => void; to?: { url: URL } | null }) => void)
		| null
}));

vi.mock('$app/navigation', () => ({
	invalidateAll: mocks.invalidateAll,
	goto: mocks.goto,
	beforeNavigate: (guard: typeof mocks.leaveGuard) => {
		mocks.leaveGuard = guard;
	}
}));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/settings/appearance') } }));

import Page from './+page.svelte';
import Harness from '../SettingsHarness.svelte';
import { barShown, discardButton, saveButton as barSave } from '$lib/settings/save-bar.testing';

const data = { theme: 'dark', density: 'comfortable', readingPane: 'on' };
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

const open = () => render(Harness, { props: { page: Page, data } as never });
/** One of the choices on show in a group (the theme pictures, the density switch). */
const option = (group: string, name: string) =>
	within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name });
const pick = (group: string, name: string) => fireEvent.click(option(group, name));
/** Which choice of a group is the one chosen, lower-cased as it is stored. */
const chosen = (group: string) =>
	within(screen.getByRole('radiogroup', { name: group }))
		.getAllByRole('radio')
		.find((radio) => radio.getAttribute('aria-checked') === 'true')
		?.textContent?.trim()
		.toLowerCase();
const saveButton = () => barSave()!;
const isLight = () => document.documentElement.classList.contains('light');
const themeColor = () => document.querySelector('meta[name=theme-color]')?.getAttribute('content');
const sent = () => fetchMock.mock.calls.map(([url, init]) => ({ url, body: JSON.parse(String(init?.body)) }));

beforeEach(() => {
	fetchMock.mockReset().mockImplementation(async () => Response.json({ success: true }));
	vi.stubGlobal('fetch', fetchMock);
	// What app.html gives the page: the theme-color meta, and the app shell.
	document.head.innerHTML = '<meta name="theme-color" content="#080b10">';
	document.documentElement.classList.remove('light');
	delete document.documentElement.dataset.accent;
	delete document.documentElement.dataset.textSize;
	delete document.documentElement.dataset.motion;
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('Settings → Appearance', () => {
	it('previews a theme as it is picked, without saving it', async () => {
		open();
		await pick('Theme', 'Light');

		expect(isLight()).toBe(true);
		expect(themeColor()).toBe('#f6f8fa');
		expect(fetchMock).not.toHaveBeenCalled();
		expect(screen.getByText('Unsaved changes')).toBeTruthy();
	});

	it('takes the preview back on Discard', async () => {
		open();
		await pick('Theme', 'Light');
		await fireEvent.click(discardButton()!);

		expect(isLight()).toBe(false);
		expect(themeColor()).toBe('#080b10');
		expect(chosen('Theme')).toBe('dark');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('takes the preview back when the page is left without saving', async () => {
		vi.stubGlobal('confirm', vi.fn(() => true));
		open();
		await pick('Theme', 'Light');

		const cancel = vi.fn();
		mocks.leaveGuard!({ willUnload: false, cancel });

		expect(cancel).not.toHaveBeenCalled();
		expect(isLight()).toBe(false);
		expect(themeColor()).toBe('#080b10');
	});

	it('keeps the preview when leaving is called off', async () => {
		vi.stubGlobal('confirm', vi.fn(() => false));
		open();
		await pick('Theme', 'Light');

		const cancel = vi.fn();
		mocks.leaveGuard!({ willUnload: false, cancel });

		expect(cancel).toHaveBeenCalled();
		expect(isLight()).toBe(true);
	});

	describe('leaving while Save is under way', () => {
		/** Save pressed for Light, and a link followed before the server answers. */
		async function leaveWhileSaving() {
			let answer!: (res: Response) => void;
			fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)));
			const confirm = vi.fn((_message: string) => true);
			vi.stubGlobal('confirm', confirm);
			mocks.goto.mockClear();
			open();
			await pick('Theme', 'Light');
			await fireEvent.click(saveButton());
			expect(sent()).toEqual([{ url: '/api/preferences/theme', body: { value: 'light' } }]);

			const cancel = vi.fn();
			mocks.leaveGuard!({ willUnload: false, cancel, to: { url: new URL('http://localhost/inbox?x=1') } });
			// Held, without asking: the change isn't unsaved, it is being saved.
			expect(confirm).not.toHaveBeenCalled();
			expect(cancel).toHaveBeenCalled();
			expect(mocks.goto).not.toHaveBeenCalled();
			return { answer, confirm };
		}

		it('waits for the save, then follows the link, keeping the look that was stored', async () => {
			const { answer, confirm } = await leaveWhileSaving();
			answer(Response.json({ success: true }));
			await vi.waitFor(() => expect(mocks.goto).toHaveBeenCalledWith('/inbox?x=1'));
			expect(isLight()).toBe(true);
			expect(confirm).not.toHaveBeenCalled();
		});

		it('stays on the page with the change and the reason when the save fails', async () => {
			const { answer, confirm } = await leaveWhileSaving();
			answer(Response.json({ error: 'Disk full' }, { status: 500 }));
			expect(await screen.findByText('Disk full')).toBeTruthy();
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(mocks.goto).not.toHaveBeenCalled();
			expect(confirm).not.toHaveBeenCalled();
			expect(chosen('Theme')).toBe('light');
			expect(isLight()).toBe(true);
			expect(barShown()).toBe(true);
		});
	});

	it('previews density on the app shell and takes it back on Discard', async () => {
		const shell = document.createElement('div');
		shell.className = 'app-shell';
		document.body.append(shell);
		try {
			open();
			await pick('Density', 'Compact');
			expect(shell.classList.contains('density-compact')).toBe(true);

			await fireEvent.click(discardButton()!);
			expect(shell.classList.contains('density-compact')).toBe(false);
		} finally {
			shell.remove();
		}
	});

	it('offers Standard and previews it as one class at a time', async () => {
		const shell = document.createElement('div');
		shell.className = 'app-shell density-comfortable';
		document.body.append(shell);
		try {
			open();
			await pick('Density', 'Standard');
			expect([...shell.classList].filter((c) => c.startsWith('density-'))).toEqual(['density-standard']);
			await pick('Density', 'Compact');
			expect([...shell.classList].filter((c) => c.startsWith('density-'))).toEqual(['density-compact']);
			await fireEvent.click(discardButton()!);
			expect([...shell.classList].filter((c) => c.startsWith('density-'))).toEqual(['density-comfortable']);
		} finally {
			shell.remove();
		}
	});

	it('saves only what changed, each to its own endpoint, and keeps the theme', async () => {
		open();
		await pick('Theme', 'Light');
		await pick('Reading pane', 'Hidden');
		await fireEvent.click(saveButton());
		expect(await screen.findByText('Saved')).toBeTruthy();

		expect(sent()).toEqual([
			{ url: '/api/preferences/theme', body: { value: 'light' } },
			{ url: '/api/preferences/appearance', body: { pane: 'hidden' } }
		]);
		expect(mocks.invalidateAll).toHaveBeenCalled();
		expect(isLight()).toBe(true);
		expect(barSave()).toBeNull();
	});

	it('keeps the changes and the preview when a save fails, naming what didn’t save', async () => {
		fetchMock.mockImplementation(async (url) =>
			url === '/api/preferences/theme' ? Response.json({ error: 'No' }, { status: 500 }) : Response.json({ success: true })
		);
		open();
		await pick('Theme', 'Light');
		await pick('Reading pane', 'Hidden');
		await fireEvent.click(saveButton());

		expect(await screen.findByText('Theme wasn’t saved: No')).toBeTruthy();
		expect(chosen('Theme')).toBe('light');
		expect(isLight()).toBe(true);
		// The reading pane went through; only the theme is left to save.
		fetchMock.mockClear().mockImplementation(async () => Response.json({ success: true }));
		await fireEvent.click(saveButton());
		await screen.findByText('Saved');
		expect(sent()).toEqual([{ url: '/api/preferences/theme', body: { value: 'light' } }]);
	});

	it('hides the bar again when a choice is put back by hand', async () => {
		open();
		await pick('Theme', 'Light');
		expect(barShown()).toBe(true);
		await pick('Theme', 'Dark');
		expect(barShown()).toBe(false);
		expect(isLight()).toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('names each switch for what it does, with its state in aria-checked', () => {
		open();
		expect(screen.getByRole('switch', { name: 'Sender pictures' }).getAttribute('aria-checked')).toBe('true');
		expect(screen.getByRole('switch', { name: 'Logos from other servers' }).getAttribute('aria-checked')).toBe('true');
		expect(chosen('Reading pane')).toBe('right');
	});

	it('maps a previous profile: pane off is Hidden, its theme and density kept', () => {
		render(Harness, { props: { page: Page, data: { theme: 'light', density: 'compact', readingPane: 'off' } } as never });
		expect(chosen('Reading pane')).toBe('hidden');
		expect(chosen('Theme')).toBe('light');
		expect(chosen('Density')).toBe('compact');
		expect(chosen('Accent')).toBe('zajel blue');
	});

	it('offers System, and saves it through the theme endpoint', async () => {
		open();
		await pick('Theme', 'System');
		await fireEvent.click(saveButton());
		expect(await screen.findByText('Saved')).toBeTruthy();
		expect(sent()).toEqual([{ url: '/api/preferences/theme', body: { value: 'system' } }]);
	});

	it('sends the finer choices together, preview lines as a number or null', async () => {
		open();
		await pick('Accent', 'Teal');
		await pick('Preview lines', '3');
		await pick('Text size', 'Large');
		await pick('Motion', 'Reduced');
		await fireEvent.click(screen.getByRole('switch', { name: 'Logos from other servers' }));
		await fireEvent.click(saveButton());
		expect(await screen.findByText('Saved')).toBeTruthy();
		expect(sent()).toEqual([
			{
				url: '/api/preferences/appearance',
				body: { accent: 'teal', previewLines: 3, externalLogos: false, textSize: 'large', motion: 'reduced' }
			}
		]);
	});

	it('previews the accent and text size on the page before Save, and takes them back on Discard', async () => {
		open();
		await pick('Accent', 'Violet');
		await pick('Text size', 'Small');
		expect(document.documentElement.dataset.accent).toBe('violet');
		expect(document.documentElement.dataset.textSize).toBe('small');
		await fireEvent.click(discardButton()!);
		expect(document.documentElement.dataset.accent).toBeUndefined();
		expect(document.documentElement.dataset.textSize).toBeUndefined();
	});

	it('draws the sample with made-up mail, inert, asking no server for a logo', async () => {
		const { container } = open();
		const sample = container.querySelector('[data-appearance-sample]')!;
		expect(sample.hasAttribute('inert')).toBe(true);
		expect(sample.querySelectorAll('a.email-row')).toHaveLength(4);
		expect(sample.querySelector('img')).toBeNull();
		await pick('Preview lines', '2');
		expect(sample.getAttribute('data-preview-lines')).toBe('2');
		await fireEvent.click(screen.getByRole('switch', { name: 'Sender pictures' }));
		expect(sample.getAttribute('data-avatars')).toBe('off');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('names the panel sizes for what each button resets, and the sample for what it is', () => {
		open();
		expect(screen.getByText('Panel sizes')).toBeTruthy();
		expect(screen.queryByText('Column widths')).toBeNull();
		for (const name of ['Reset folder width', 'Reset list width', 'Reset list height']) {
			expect(screen.getByRole('button', { name })).toBeTruthy();
		}
		expect(screen.getByText('Sample messages. Your inbox stays unchanged.')).toBeTruthy();
	});

	it('resets only Appearance, after asking, and says what stays', async () => {
		const confirm = vi.fn((_message: string) => true);
		vi.stubGlobal('confirm', confirm);
		open();
		await fireEvent.click(screen.getByRole('button', { name: 'Reset appearance' }));
		expect(confirm.mock.calls[0][0]).toContain('Signatures, rules, accounts and every other setting stay as they are.');
		await screen.findByText('Appearance is back to its defaults.');
		expect(sent()).toEqual([{ url: '/api/preferences/appearance/reset', body: {} }]);
	});

	it('does nothing when the reset is cancelled', async () => {
		vi.stubGlobal('confirm', vi.fn(() => false));
		open();
		await fireEvent.click(screen.getByRole('button', { name: 'Reset appearance' }));
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
