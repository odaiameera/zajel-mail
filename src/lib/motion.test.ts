// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { DURATION, EASE, cubicBezier, motionLevel, toastIn } from './motion';

afterEach(() => {
	delete document.documentElement.dataset.motion;
});

describe('motion', () => {
	it('keeps the brief’s durations', () => {
		expect(DURATION).toEqual({ row: 100, control: 120, menu: 150, panel: 180, toast: 200, drawer: 220, assistant: 240 });
	});

	it('follows the CSS curves', () => {
		const linear = cubicBezier(0, 0, 1, 1);
		expect(linear(0.5)).toBeCloseTo(0.5, 3);
		// The entry curve rises fast: most of the way by half time.
		expect(EASE.enter(0.5)).toBeGreaterThan(0.85);
		// The exit curve starts slow.
		expect(EASE.exit(0.25)).toBeLessThan(0.1);
		expect(EASE.standard(0)).toBe(0);
		expect(EASE.standard(1)).toBe(1);
	});

	it('drops travel with reduced motion and everything with motion off', () => {
		const node = document.createElement('div');
		expect(motionLevel()).toBe('full');
		expect(toastIn(node).css(0)).toBe('opacity: 0; transform: translateY(12px);');
		expect(toastIn(node).duration).toBe(200);
		document.documentElement.dataset.motion = 'reduced';
		expect(toastIn(node).css(0)).toBe('opacity: 0; transform: translateY(0px);');
		document.documentElement.dataset.motion = 'off';
		expect(toastIn(node).duration).toBe(0);
	});
});
