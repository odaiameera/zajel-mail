import { describe, expect, it } from 'vitest';
import { DEFAULT_DENSITY, isDensity, parseDensity } from './mail-prefs';

describe('density', () => {
	it('gives a profile with no stored choice Standard', () => {
		expect(DEFAULT_DENSITY).toBe('standard');
		expect(parseDensity(undefined)).toBe('standard');
		expect(parseDensity(null)).toBe('standard');
	});

	it('keeps a stored choice exactly', () => {
		expect(parseDensity('comfortable')).toBe('comfortable');
		expect(parseDensity('compact')).toBe('compact');
		expect(parseDensity('standard')).toBe('standard');
	});

	it('treats an unknown stored value as no choice', () => {
		expect(parseDensity('cozy')).toBe('standard');
		expect(parseDensity('')).toBe('standard');
	});

	it('accepts only the three densities', () => {
		expect(isDensity('standard')).toBe(true);
		expect(isDensity('Compact')).toBe(false);
		expect(isDensity(7)).toBe(false);
	});
});

import { MARK_READ_NEVER, parseMarkReadDelay } from './mail-prefs';

describe('mark as read delay', () => {
	it('reads Never as its own value', () => {
		expect(parseMarkReadDelay('never')).toBe(MARK_READ_NEVER);
	});

	it('keeps stored delays exactly, Immediately included', () => {
		expect(parseMarkReadDelay('0')).toBe(0);
		expect(parseMarkReadDelay('1000')).toBe(1000);
		expect(parseMarkReadDelay('2500')).toBe(2500);
		expect(parseMarkReadDelay('10000')).toBe(10000);
	});

	it('falls back to the default for nothing or nonsense', () => {
		expect(parseMarkReadDelay(undefined)).toBe(1000);
		expect(parseMarkReadDelay('soon')).toBe(1000);
	});
});
