import { DEFAULT_ACCENT, effectiveMotion, type Accent, type Motion, type TextSize } from '$lib/appearance';

/**
 * Puts a theme on the page: the class every colour hangs off, and the
 * browser bar's colour to match (it stays on --color-surface for the theme,
 * as in an installed app and on a phone).
 *
 * The first paint takes the theme from a cookie (see app.html), before any
 * of the app has loaded. This is for every change after that: a theme
 * picked in Settings, one brought in by Import or put back by Reset, and a
 * browser whose cookie still held the theme from before it was changed
 * somewhere else.
 *
 * `system` follows the operating system's light or dark setting, now and as
 * it changes (watchSystemTheme).
 */
export function applyTheme(theme: string): void {
	if (typeof document === 'undefined') return;
	const light = theme === 'light' || (theme === 'system' && systemPrefersLight());
	document.documentElement.classList.toggle('light', light);
	document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#f6f8fa' : '#080b10');
}

function systemPrefersLight(): boolean {
	return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches;
}

/** While `theme` is System, re-apply it whenever the system's setting changes. */
export function watchSystemTheme(theme: string): () => void {
	if (theme !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
	const query = window.matchMedia('(prefers-color-scheme: light)');
	const onChange = () => applyTheme('system');
	query.addEventListener('change', onChange);
	return () => query.removeEventListener('change', onChange);
}

/**
 * The rest of the look that lives on <html>: the accent, the text size and
 * the motion. The system asking for less motion limits Full to Reduced.
 */
export function applyLook(look: { accent: Accent; textSize: TextSize; motion: Motion }): void {
	if (typeof document === 'undefined') return;
	const html = document.documentElement;
	if (look.accent === DEFAULT_ACCENT) delete html.dataset.accent;
	else html.dataset.accent = look.accent;
	if (look.textSize === 'default') delete html.dataset.textSize;
	else html.dataset.textSize = look.textSize;
	const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const motion = effectiveMotion(look.motion, reduced);
	if (motion === 'full') delete html.dataset.motion;
	else html.dataset.motion = motion;
}
