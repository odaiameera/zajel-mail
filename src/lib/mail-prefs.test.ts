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
