// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/svelte';

vi.mock('$app/navigation', () => ({ invalidateAll: vi.fn() }));

import Page from './+page.svelte';
import { PREF_KEYS } from '$lib/server/preferences';
import { PREFERENCES } from '$lib/preference-keys';

afterEach(cleanup);

describe('Settings → Backup & reset', () => {
	it('says what a backup holds: every preference the server exports, imports and resets', () => {
		const { container } = render(Page);
		const preview = container.querySelector('[data-settings-preview]');
		expect(preview?.getAttribute('aria-label')).toBe('What a backup holds');
		const text = preview?.textContent ?? '';
		for (const key of PREF_KEYS) {
			const description = PREFERENCES.find((p) => p.key === key)!.description;
			expect(text).toContain(description);
		}
		// Information only: nothing in it can be pressed or focused.
		expect(preview?.querySelectorAll('a, button, input, select, textarea, [tabindex]').length).toBe(0);
	});
});
