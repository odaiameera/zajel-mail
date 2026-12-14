import { prefersReducedMotion } from '$lib/transitions';

/**
 * One set of timings and curves for the whole app (review §20). The CSS
 * custom properties in layout.css carry the same values for what CSS
 * animates; this is for what Svelte animates.
 *
 * Reduced motion keeps fades and drops travel and scaling; Off drops
 * nonessential animation. How long a notice stays up to be read (and its
 * Undo pressed) is separate from these.
 */
export const DURATION = {
	row: 100,
	control: 120,
	menu: 150,
	panel: 180,
	toast: 200,
	drawer: 220,
	assistant: 240
} as const;

/** A CSS cubic-bezier curve as an easing function for Svelte transitions. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
	const sample = (a1: number, a2: number, t: number) => 3 * a1 * (1 - t) ** 2 * t + 3 * a2 * (1 - t) * t ** 2 + t ** 3;
	const slope = (a1: number, a2: number, t: number) => 3 * a1 * (1 - t) ** 2 + 6 * (a2 - a1) * (1 - t) * t + 3 * (1 - a2) * t ** 2;
	return (x: number) => {
		if (x <= 0) return 0;
		if (x >= 1) return 1;
		// Newton's method for the t whose x is the given x, then its y.
		let t = x;
		for (let i = 0; i < 8; i++) {
			const dx = sample(x1, x2, t) - x;
			const d = slope(x1, x2, t);
			if (Math.abs(dx) < 1e-6 || d === 0) break;
			t = Math.min(1, Math.max(0, t - dx / d));
		}
		return sample(y1, y2, t);
	};
}

export const EASE = {
	standard: cubicBezier(0.2, 0, 0, 1),
	enter: cubicBezier(0.16, 1, 0.3, 1),
	exit: cubicBezier(0.4, 0, 1, 1)
};

/** Off: no animation. Reduced: fades only. Full: as designed. */
export function motionLevel(): 'full' | 'reduced' | 'off' {
	if (typeof document !== 'undefined' && document.documentElement.dataset.motion === 'off') return 'off';
	return prefersReducedMotion() ? 'reduced' : 'full';
}

/** A notice rising into place: a fade alone with reduced motion, nothing with motion off. */
export function toastIn(node: Element, { leaving = false }: { leaving?: boolean } = {}) {
	const level = motionLevel();
	const duration = level === 'off' ? 0 : leaving ? DURATION.control : DURATION.toast;
	const travel = level === 'full' ? 12 : 0;
	void node;
	return {
		duration,
		easing: leaving ? EASE.exit : EASE.enter,
		css: (t: number) => `opacity: ${t}; transform: translateY(${(1 - t) * travel}px);`
	};
}
