import { parseDensity, type Density } from '$lib/mail-prefs';

/**
 * Settings → Appearance (review §12): every choice, the preference key it is
 * stored under, and its value when nothing was chosen. Stored as strings
 * like every preference; read here once, for the server and the page.
 *
 * A missing value is not the same as a chosen one: `chosen` says which were
 * picked, so a default can change later without overriding anyone's choice.
 *
 * Keys and their old values stay compatible: `theme` gains `system`,
 * `reading_pane` keeps on/off (on is Right or Bottom, decided by the new
 * `pane_position`), and the rest are new keys that older code ignores.
 */

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
/** What a profile with no choice gets: dark, as before System existed. */
export const DEFAULT_THEME: Theme = 'dark';

export const ACCENTS = [
	{ id: 'blue', label: 'Zajel Blue', swatch: '#2563c7' },
	{ id: 'indigo', label: 'Indigo', swatch: '#4d5ad5' },
	{ id: 'violet', label: 'Violet', swatch: '#7b4bcf' },
	{ id: 'teal', label: 'Teal', swatch: '#137370' },
	{ id: 'emerald', label: 'Emerald', swatch: '#1f7550' },
	{ id: 'orange', label: 'Orange', swatch: '#ac4a11' },
	{ id: 'graphite', label: 'Graphite', swatch: '#5d6877' }
] as const;
export type Accent = (typeof ACCENTS)[number]['id'];
export const DEFAULT_ACCENT: Accent = 'blue';

export const PANE_POSITIONS = ['right', 'bottom', 'hidden'] as const;
export type PanePosition = (typeof PANE_POSITIONS)[number];

/** Preview lines: `null` follows the density (Comfortable 2, Standard 1, Compact none). */
export const PREVIEW_LINES = [0, 1, 2, 3] as const;
export type PreviewLines = (typeof PREVIEW_LINES)[number];

export const TEXT_SIZES = [
	{ id: 'small', label: 'Small', scale: 0.9375 },
	{ id: 'default', label: 'Default', scale: 1 },
	{ id: 'large', label: 'Large', scale: 1.125 }
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]['id'];

export const MOTIONS = ['full', 'reduced', 'off'] as const;
export type Motion = (typeof MOTIONS)[number];

export interface Appearance {
	theme: Theme;
	accent: Accent;
	density: Density;
	previewLines: PreviewLines | null;
	pane: PanePosition;
	avatars: boolean;
	/** Sender logos looked up on other servers (Gravatar, BIMI). Off: no lookups. */
	externalLogos: boolean;
	separators: boolean;
	textSize: TextSize;
	motion: Motion;
	/** Which of these were chosen rather than defaulted. */
	chosen: Record<Exclude<keyof Appearance, 'chosen'>, boolean>;
}

/** The stored keys Appearance owns: what its own reset clears. */
export const APPEARANCE_KEYS = [
	'theme',
	'accent',
	'density',
	'preview_lines',
	'reading_pane',
	'pane_position',
	'show_avatars',
	'external_logos',
	'row_separators',
	'text_size',
	'motion'
] as const;

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const onOff = (raw: string | undefined, fallback: boolean) => (raw === 'on' ? true : raw === 'off' ? false : fallback);

export function readAppearance(prefs: Record<string, string | undefined>): Appearance {
	const theme = isOneOf(THEMES, prefs.theme) ? prefs.theme : DEFAULT_THEME;
	const accent = isOneOf(ACCENTS.map((a) => a.id), prefs.accent) ? (prefs.accent as Accent) : DEFAULT_ACCENT;
	const lines = prefs.preview_lines === undefined ? NaN : Number(prefs.preview_lines);
	const previewLines = (PREVIEW_LINES as readonly number[]).includes(lines) ? (lines as PreviewLines) : null;
	// The pane: off is Hidden; on is Right unless Bottom was chosen.
	const paneOn = prefs.reading_pane !== 'off';
	const pane: PanePosition = !paneOn ? 'hidden' : prefs.pane_position === 'bottom' ? 'bottom' : 'right';
	const textSize = isOneOf(TEXT_SIZES.map((t) => t.id), prefs.text_size) ? (prefs.text_size as TextSize) : 'default';
	const motion = isOneOf(MOTIONS, prefs.motion) ? prefs.motion : 'full';
	return {
		theme,
		accent,
		density: parseDensity(prefs.density),
		previewLines,
		pane,
		avatars: onOff(prefs.show_avatars, true),
		externalLogos: onOff(prefs.external_logos, true),
		separators: onOff(prefs.row_separators, true),
		textSize,
		motion,
		chosen: {
			theme: isOneOf(THEMES, prefs.theme),
			accent: prefs.accent !== undefined,
			density: prefs.density !== undefined,
			previewLines: previewLines !== null,
			pane: prefs.reading_pane !== undefined || prefs.pane_position !== undefined,
			avatars: prefs.show_avatars !== undefined,
			externalLogos: prefs.external_logos !== undefined,
			separators: prefs.row_separators !== undefined,
			textSize: prefs.text_size !== undefined,
			motion: prefs.motion !== undefined
		}
	};
}

/** The stored values for a pane position: on/off, plus Right or Bottom. */
export function panePrefs(pane: PanePosition): { reading_pane: 'on' | 'off'; pane_position?: 'right' | 'bottom' } {
	if (pane === 'hidden') return { reading_pane: 'off' };
	return { reading_pane: 'on', pane_position: pane };
}

/**
 * The few choices the first paint needs before any script runs (accent,
 * text size, motion), as a short cookie the inline script in app.html reads:
 * `a=indigo&t=large&m=reduced`. Only what differs from the default.
 */
export function lookHint(a: Pick<Appearance, 'accent' | 'textSize' | 'motion'>): string {
	const parts: string[] = [];
	if (a.accent !== DEFAULT_ACCENT) parts.push(`a=${a.accent}`);
	if (a.textSize !== 'default') parts.push(`t=${a.textSize}`);
	if (a.motion !== 'full') parts.push(`m=${a.motion}`);
	return parts.join('&');
}

/** The motion actually used: the system asking for less limits Full to Reduced. */
export function effectiveMotion(chosen: Motion, systemReduced: boolean): Motion {
	return chosen === 'full' && systemReduced ? 'reduced' : chosen;
}
