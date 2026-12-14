import { describe, expect, it } from 'vitest';
import { MARK_READ_NEVER } from '$lib/mail-prefs';
import { autosavePreset, autosaveSeconds, CUSTOM, markReadMs, markReadPreset } from './timing-presets';

describe('mark as read presets', () => {
	it('shows a stored preset as that preset', () => {
		expect(markReadPreset(0)).toBe('0');
		expect(markReadPreset(2000)).toBe('2');
		expect(markReadPreset(5000)).toBe('5');
		expect(markReadPreset(10_000)).toBe('10');
		expect(markReadPreset(MARK_READ_NEVER)).toBe('never');
	});

	it('shows any other stored value as Custom, and sends it back unchanged', () => {
		for (const ms of [1000, 1500, 2500, 7300, 9900]) {
			expect(markReadPreset(ms)).toBe(CUSTOM);
			expect(markReadMs(CUSTOM, ms / 1000)).toBe(ms);
		}
	});

	it('turns each preset into its delay; zero is Immediately', () => {
		expect(markReadMs('0', null)).toBe(0);
		expect(markReadMs('2', 99)).toBe(2000);
		expect(markReadMs('never', null)).toBe(MARK_READ_NEVER);
	});

	it('rounds Custom to the tenth of a second the field takes', () => {
		expect(markReadMs(CUSTOM, 1.234)).toBe(1200);
		expect(markReadMs(CUSTOM, 0.05)).toBe(100);
	});
});

describe('autosave presets', () => {
	it('round-trips presets and custom values exactly', () => {
		for (const s of [5, 10, 30, 60]) {
			expect(autosavePreset(s)).toBe(String(s));
			expect(autosaveSeconds(String(s), null)).toBe(s);
		}
		for (const s of [7, 15, 45, 120]) {
			expect(autosavePreset(s)).toBe(CUSTOM);
			expect(autosaveSeconds(CUSTOM, s)).toBe(s);
		}
		expect(autosavePreset(null)).toBe(CUSTOM);
	});
});
