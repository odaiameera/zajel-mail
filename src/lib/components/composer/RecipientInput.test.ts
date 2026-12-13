// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';

vi.mock('$lib/stores/addressBook', async () => {
	const { readable } = await import('svelte/store');
	return { addressBook: readable({ people: [], lists: [] }), loadAddressBook: () => Promise.resolve() };
});

import RecipientInput from './RecipientInput.svelte';

let value = '';
function mount() {
	value = '';
	render(RecipientInput, {
		props: {
			label: 'To',
			get value() {
				return value;
			},
			set value(v: string) {
				value = v;
			}
		}
	});
	return screen.getByLabelText('To') as HTMLInputElement;
}

async function type(input: HTMLInputElement, text: string) {
	await fireEvent.focus(input);
	await fireEvent.input(input, { target: { value: text } });
}

beforeEach(() => localStorage.setItem('recent-recipients', JSON.stringify(['joann@corp.test', 'bob.wrong@example.test'])));
afterEach(() => {
	cleanup();
	localStorage.clear();
});

describe('RecipientInput: what Enter puts in', () => {
	it('Cmd/Ctrl+Enter keeps the typed address, not a suggestion that merely contains it', async () => {
		const input = mount();
		await type(input, 'ann@corp.test');
		const ev = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true });
		input.dispatchEvent(ev);
		expect(value).toBe('ann@corp.test');
		// Left for the composer, which sends on it.
		expect(ev.defaultPrevented).toBe(false);
	});

	it('Cmd/Ctrl+Enter on a half-typed name commits what was typed, too', async () => {
		const input = mount();
		await type(input, 'bob');
		await fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
		expect(value).toBe('bob');
	});

	it('plain Enter on a complete address keeps it as typed', async () => {
		const input = mount();
		await type(input, 'ann@corp.test');
		await fireEvent.keyDown(input, { key: 'Enter' });
		expect(value).toBe('ann@corp.test');
	});

	it('plain Enter on a partial entry still takes the top suggestion', async () => {
		const input = mount();
		await type(input, 'bob');
		await fireEvent.keyDown(input, { key: 'Enter' });
		expect(value).toBe('bob.wrong@example.test');
	});

	it('a suggestion chosen with the arrow keys wins over a typed address', async () => {
		const input = mount();
		await type(input, 'ann@corp.test');
		await fireEvent.keyDown(input, { key: 'ArrowDown' });
		await fireEvent.keyDown(input, { key: 'ArrowUp' });
		await fireEvent.keyDown(input, { key: 'Enter' });
		expect(value).toBe('joann@corp.test');
	});
});
