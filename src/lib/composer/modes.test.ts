import { describe, expect, it } from 'vitest';
import { chooseOpenMode } from './modes';

describe('chooseOpenMode', () => {
	it('opens a new message in an empty reading pane', () => {
		expect(chooseOpenMode({ remembered: null, readerAvailable: true, referencesMail: false })).toBe('integrated');
	});

	it('floats when there is no reading pane to write in', () => {
		expect(chooseOpenMode({ remembered: null, readerAvailable: false, referencesMail: false })).toBe('popup');
		expect(chooseOpenMode({ remembered: 'integrated', readerAvailable: false, referencesMail: false })).toBe('popup');
	});

	it('floats a reply or forward, next to the mail it answers', () => {
		expect(chooseOpenMode({ remembered: null, readerAvailable: true, referencesMail: true })).toBe('popup');
		expect(chooseOpenMode({ remembered: 'integrated', readerAvailable: true, referencesMail: true })).toBe('popup');
	});

	it('keeps an explicit choice when it can', () => {
		expect(chooseOpenMode({ remembered: 'popup', readerAvailable: true, referencesMail: false })).toBe('popup');
		expect(chooseOpenMode({ remembered: 'fullscreen', readerAvailable: true, referencesMail: false })).toBe('fullscreen');
		expect(chooseOpenMode({ remembered: 'fullscreen', readerAvailable: false, referencesMail: true })).toBe('fullscreen');
	});
});
