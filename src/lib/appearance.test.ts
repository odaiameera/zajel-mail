import { describe, expect, it } from 'vitest';
import { effectiveMotion, lookHint, panePrefs, readAppearance } from './appearance';

describe('readAppearance', () => {
	it('gives a new profile the defaults, and marks nothing as chosen', () => {
		const a = readAppearance({});
		expect(a).toMatchObject({
			theme: 'dark',
			accent: 'blue',
			density: 'standard',
			previewLines: null,
			pane: 'right',
			avatars: true,
			externalLogos: true,
			separators: true,
			textSize: 'default',
			motion: 'full'
		});
		expect(Object.values(a.chosen).some(Boolean)).toBe(false);
	});

	it('keeps a previous profile’s choices: light theme, compact, the pane off', () => {
		const a = readAppearance({ theme: 'light', density: 'compact', reading_pane: 'off' });
		expect(a.theme).toBe('light');
		expect(a.density).toBe('compact');
		expect(a.pane).toBe('hidden');
		expect(a.chosen).toMatchObject({ theme: true, density: true, pane: true, accent: false });
	});

	it('maps a pane that was on to Right, and Bottom only when chosen', () => {
		expect(readAppearance({ reading_pane: 'on' }).pane).toBe('right');
		expect(readAppearance({ reading_pane: 'on', pane_position: 'bottom' }).pane).toBe('bottom');
		// Switched off from the list, a Bottom pane comes back as Bottom.
		expect(readAppearance({ reading_pane: 'off', pane_position: 'bottom' }).pane).toBe('hidden');
	});

	it('reads System, the new choices, and ignores junk', () => {
		const a = readAppearance({
			theme: 'system',
			accent: 'teal',
			preview_lines: '3',
			show_avatars: 'off',
			external_logos: 'off',
			row_separators: 'off',
			text_size: 'large',
			motion: 'reduced'
		});
		expect(a).toMatchObject({ theme: 'system', accent: 'teal', previewLines: 3, avatars: false, externalLogos: false, separators: false, textSize: 'large', motion: 'reduced' });
		const junk = readAppearance({ theme: 'midnight', accent: 'pink', preview_lines: '9', text_size: 'huge', motion: 'wild' });
		expect(junk).toMatchObject({ theme: 'dark', accent: 'blue', previewLines: null, textSize: 'default', motion: 'full' });
	});

	it('treats zero preview lines as a choice', () => {
		expect(readAppearance({ preview_lines: '0' }).previewLines).toBe(0);
	});
});

describe('panePrefs', () => {
	it('stores Hidden as off and keeps the old on/off key for the rest', () => {
		expect(panePrefs('hidden')).toEqual({ reading_pane: 'off' });
		expect(panePrefs('right')).toEqual({ reading_pane: 'on', pane_position: 'right' });
		expect(panePrefs('bottom')).toEqual({ reading_pane: 'on', pane_position: 'bottom' });
	});
});

describe('lookHint', () => {
	it('carries only what differs from the default', () => {
		expect(lookHint({ accent: 'blue', textSize: 'default', motion: 'full' })).toBe('');
		expect(lookHint({ accent: 'violet', textSize: 'large', motion: 'off' })).toBe('a=violet&t=large&m=off');
	});
});

describe('effectiveMotion', () => {
	it('lets the system’s reduced motion limit Full, and nothing else', () => {
		expect(effectiveMotion('full', true)).toBe('reduced');
		expect(effectiveMotion('full', false)).toBe('full');
		expect(effectiveMotion('off', true)).toBe('off');
		expect(effectiveMotion('reduced', false)).toBe('reduced');
	});
});
