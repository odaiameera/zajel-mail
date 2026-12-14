// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';

const mocks = vi.hoisted(() => ({
	leaveGuard: null as
		| ((navigation: { willUnload: boolean; cancel: () => void; to?: { url: URL } | null }) => void)
		| null
}));

vi.mock('$app/navigation', () => ({
	invalidateAll: vi.fn(async () => {}),
	goto: vi.fn(),
	beforeNavigate: (guard: typeof mocks.leaveGuard) => {
		mocks.leaveGuard = guard;
	}
}));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/settings/calendar') } }));

import Harness from './SettingsHarness.svelte';
import Calendar from './calendar/+page.svelte';
import Appearance from './appearance/+page.svelte';
import Backup from './backup/+page.svelte';
import Messages from './messages/+page.svelte';

const data = { calendarWeekStart: 1, theme: 'dark', density: 'comfortable', readingPane: 'on' };
const messagesData = {
	...data,
	defaultSort: 'date_desc',
	markReadDelay: 0,
	autoLoadImages: 'contacts_only',
	trashRetentionDays: 30,
	otpTrashAfterCopy: true,
	conversations: true,
	composerFont: 'Calibri',
	composerFontSize: '12',
	autoSaveInterval: 10,
	undoSendSeconds: 10
};
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
import { bar, barShown, barText, discardButton, saveButton } from '$lib/settings/save-bar.testing';

beforeEach(() => {
	fetchMock.mockReset().mockImplementation(async () => Response.json({ success: true }));
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('the settings Save bar', () => {
	it('is hidden on a page with settings until one is changed, taking its room all along', async () => {
		render(Harness, { props: { page: Calendar, data } as never });
		// In the layout from the start, so showing it moves nothing.
		expect(bar()).toBeTruthy();
		expect(barShown()).toBe(false);
		expect(saveButton()).toBeNull();

		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		expect(barShown()).toBe(true);
		expect(saveButton()?.disabled).toBe(false);
	});

	it('shows it is saving, with both buttons disabled, then says "Saved" and goes', async () => {
		let answer!: (res: Response) => void;
		fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)));
		render(Harness, { props: { page: Calendar, data } as never });
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		await fireEvent.click(saveButton()!);

		expect(saveButton()).toBeNull();
		const saving = screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement;
		expect(saving.disabled).toBe(true);
		expect(discardButton()!.disabled).toBe(true);

		answer(Response.json({ success: true }));
		await vi.waitFor(() => expect(barText()).toBe('Saved'));
		expect(saveButton()).toBeNull();
		expect(discardButton()).toBeNull();
		await vi.waitFor(() => expect(barShown()).toBe(false), { timeout: 3000 });
	});

	it('says "Saved" with a tick, and with no buttons beside it', async () => {
		render(Harness, { props: { page: Calendar, data } as never });
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		// While there is something to save, the pill is the one with the buttons.
		expect(bar().querySelector('.saved')).toBeNull();
		await fireEvent.click(saveButton()!);
		await vi.waitFor(() => expect(barText()).toBe('Saved'));
		const pill = bar().querySelector('.saved');
		expect(pill).toBeTruthy();
		expect(pill!.querySelector('.tick svg')).toBeTruthy();
		expect(within(bar()).queryAllByRole('button')).toEqual([]);

		// Changed again while it still says so: back to the buttons at once.
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '6' } });
		expect(bar().querySelector('.saved')).toBeNull();
		expect(barText()).toBe('Unsaved changes');
	});

	it('stays away from a page that only has actions', () => {
		render(Harness, { props: { page: Backup, data } as never });
		expect(screen.getByRole('heading', { name: 'Backup & reset' })).toBeTruthy();
		expect(saveButton()).toBeNull();
	});

	it('follows the page that is open as one settings page gives way to another', async () => {
		const { rerender } = render(Harness, { props: { page: Calendar, data } as never });
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		await fireEvent.click(saveButton()!);
		expect(await screen.findByText('Saved')).toBeTruthy();

		// On to a page with no settings: no bar, and no "Saved" left behind.
		await rerender({ page: Backup, data } as never);
		expect(saveButton()).toBeNull();
		expect(screen.queryByText('Saved')).toBeNull();

		// And to another with its own: no bar until it has a change of its own.
		await rerender({ page: Appearance, data } as never);
		expect(barShown()).toBe(false);
		expect(screen.queryByText('Saved')).toBeNull();
		await fireEvent.click(screen.getByRole('switch', { name: 'Sender pictures' }));
		await fireEvent.click(saveButton()!);
		expect(await screen.findByText('Saved')).toBeTruthy();

		expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
			'/api/preferences/calendar',
			'/api/preferences/appearance'
		]);
	});

	it('goes on working when one page with settings follows another directly', async () => {
		const { rerender } = render(Harness, { props: { page: Calendar, data } as never });
		// Straight from one page with settings to the next, as a click in the
		// menu does it: the new page is there before the old one is taken down.
		await rerender({ page: Appearance, data } as never);
		expect(barShown()).toBe(false);
		await fireEvent.click(screen.getByRole('switch', { name: 'Sender pictures' }));
		expect(barShown()).toBe(true);
		await fireEvent.click(saveButton()!);
		expect(await screen.findByText('Saved')).toBeTruthy();
		expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/preferences/appearance']);

		// And back again.
		await rerender({ page: Calendar, data } as never);
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		expect(barShown()).toBe(true);
		expect(saveButton()?.disabled).toBe(false);
	});

	it('keeps every section of the next page: both of Messages & composer save after another page', async () => {
		const { rerender } = render(Harness, { props: { page: Calendar, data } as never });
		await rerender({ page: Messages, data: messagesData } as never);
		await fireEvent.change(screen.getByLabelText('Default sort'), { target: { value: 'date_asc' } });
		await fireEvent.change(screen.getByLabelText('Default font'), { target: { value: 'Georgia' } });
		await fireEvent.click(saveButton()!);
		expect(await screen.findByText('Saved')).toBeTruthy();
		expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
			'/api/preferences/composer',
			'/api/preferences/mail'
		]);
	});

	it('doesn’t ask about leaving a page whose changes were saved, or one with no settings', async () => {
		const confirm = vi.fn(() => false);
		vi.stubGlobal('confirm', confirm);
		const leave = () => {
			const cancel = vi.fn();
			mocks.leaveGuard!({ willUnload: false, cancel });
			return cancel;
		};

		const { rerender } = render(Harness, { props: { page: Calendar, data } as never });
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '6' } });
		expect(leave()).toHaveBeenCalled();

		await fireEvent.click(saveButton()!);
		await screen.findByText('Saved');
		expect(leave()).not.toHaveBeenCalled();

		await rerender({ page: Backup, data } as never);
		expect(leave()).not.toHaveBeenCalled();
		expect(confirm).toHaveBeenCalledTimes(1);
	});

	it('doesn’t ask, or drop anything, when the page already open is picked again', async () => {
		const confirm = vi.fn(() => true);
		vi.stubGlobal('confirm', confirm);
		render(Harness, { props: { page: Calendar, data } as never });
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });

		const cancel = vi.fn();
		mocks.leaveGuard!({ willUnload: false, cancel, to: { url: new URL('http://localhost/settings/calendar') } });
		expect(confirm).not.toHaveBeenCalled();
		expect(cancel).not.toHaveBeenCalled();
		expect((screen.getByLabelText('Week starts on') as HTMLSelectElement).value).toBe('0');
		expect(barShown()).toBe(true);

		// Another page still asks.
		mocks.leaveGuard!({ willUnload: false, cancel, to: { url: new URL('http://localhost/settings/composer') } });
		expect(confirm).toHaveBeenCalledTimes(1);
	});

	it('shows a long reason in full, with no tooltip standing in for it', async () => {
		const reason =
			'The server couldn’t store this setting because the preferences file is locked by another session; close the other window and try again, or sign out and back in.';
		fetchMock.mockImplementationOnce(async () => Response.json({ error: reason }, { status: 500 }));
		render(Harness, { props: { page: Calendar, data } as never });
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		await fireEvent.click(saveButton()!);

		await vi.waitFor(() => expect(barText()).toBe(reason));
		const status = within(bar()).getByRole('status');
		expect(status.className).not.toMatch(/line-clamp|truncate/);
		expect(status.getAttribute('title')).toBeNull();
		// Nothing holds the bar to one height: it grows with the text.
		expect(bar().outerHTML).not.toMatch(/(?<![\w-])h-(14|11)\b/);
	});

	it('says the server couldn’t be reached, not the browser’s words, when the request never got there', async () => {
		fetchMock.mockImplementationOnce(async () => {
			throw new TypeError('Failed to fetch');
		});
		render(Harness, { props: { page: Calendar, data } as never });
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		await fireEvent.click(saveButton()!);
		await vi.waitFor(() => expect(barText()).toBe('Couldn’t reach the server. Try again.'));
	});

	it('keeps its status line in the accessibility tree all along, changing only its text', async () => {
		render(Harness, { props: { page: Calendar, data } as never });
		// Found without `hidden`: not hidden from assistive technology while the bar is.
		const status = screen.getByRole('status');
		expect(within(bar()).getByRole('status')).toBe(status);
		expect(status.textContent?.trim()).toBe('');
		expect(bar().closest('[aria-hidden="true"]')).toBeNull();

		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		expect(screen.getByRole('status')).toBe(status);
		expect(status.textContent?.trim()).toBe('Unsaved changes');
	});

	describe('Ctrl+S / Cmd+S', () => {
		async function changed() {
			render(Harness, { props: { page: Calendar, data } as never });
			await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		}
		const press = (target: Element, meta = false) =>
			fireEvent.keyDown(target, { key: 's', ctrlKey: !meta, metaKey: meta, bubbles: true });

		it('saves with focus on the page body or in the settings content', async () => {
			await changed();
			await press(document.body);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
			await vi.waitFor(() => expect(barText()).toBe('Saved'));

			await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '6' } });
			await press(screen.getByLabelText('Week starts on'), true);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
		});

		it('leaves it alone in a dialog, in something with its own Save, and outside the settings', async () => {
			await changed();
			const content = document.querySelector('[data-settings-content]')!;
			const dialog = document.createElement('div');
			dialog.setAttribute('role', 'dialog');
			dialog.innerHTML = '<input aria-label="In a dialog">';
			const editor = document.createElement('div');
			editor.dataset.ownSave = '';
			editor.innerHTML = '<div contenteditable="true" aria-label="Editor"></div>';
			content.append(dialog, editor);
			// The composer or the assistant's prompt: elsewhere in the app.
			const prompt = document.createElement('textarea');
			document.body.append(prompt);
			try {
				for (const target of [dialog.querySelector('input')!, editor.firstElementChild!, prompt]) {
					expect(await press(target)).toBe(true); // not prevented: the browser's or the editor's own
				}
				expect(fetchMock).not.toHaveBeenCalled();
				expect(barShown()).toBe(true);
			} finally {
				dialog.remove();
				editor.remove();
				prompt.remove();
			}
		});
	});

	it('starts the page again from the new account’s values when the account in use changes', async () => {
		const { rerender } = render(Harness, {
			props: { page: Calendar, data: { ...data, activeAccountId: 'acct-1' } } as never
		});
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '0' } });
		expect(barShown()).toBe(true);

		// The same account reloading keeps what was typed.
		await rerender({ page: Calendar, data: { ...data, calendarWeekStart: 6, activeAccountId: 'acct-1' } } as never);
		expect((screen.getByLabelText('Week starts on') as HTMLSelectElement).value).toBe('0');

		await rerender({ page: Calendar, data: { ...data, calendarWeekStart: 6, activeAccountId: 'acct-2' } } as never);
		expect((screen.getByLabelText('Week starts on') as HTMLSelectElement).value).toBe('6');
		expect(barShown()).toBe(false);

		// The new account's page saves like any other.
		await fireEvent.change(screen.getByLabelText('Week starts on'), { target: { value: '1' } });
		expect(barShown()).toBe(true);
		expect(saveButton()?.disabled).toBe(false);
	});
});
