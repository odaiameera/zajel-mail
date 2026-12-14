import { MARK_READ_NEVER } from '$lib/mail-prefs';

/**
 * Settings → Messages & composer offers its timings as presets with a
 * Custom choice (review §13). A stored value that is one of the presets
 * shows as that preset; any other shows as Custom with the value itself,
 * so nothing anyone saved is changed by opening the page. Only a choice
 * made on the page is sent.
 */

export const CUSTOM = 'custom';

/** "Mark as read": preset → milliseconds. Zero is Immediately. */
export const MARK_READ_PRESETS: { value: string; label: string; ms: number }[] = [
	{ value: '0', label: 'Immediately', ms: 0 },
	{ value: '2', label: 'After 2 seconds', ms: 2000 },
	{ value: '5', label: 'After 5 seconds', ms: 5000 },
	{ value: '10', label: 'After 10 seconds', ms: 10_000 },
	{ value: 'never', label: 'Never automatically', ms: MARK_READ_NEVER }
];

export function markReadPreset(ms: number): string {
	return MARK_READ_PRESETS.find((p) => p.ms === ms)?.value ?? CUSTOM;
}

/** Milliseconds for a preset, or for Custom's seconds (to the tenth). */
export function markReadMs(preset: string, customSeconds: number | null): number {
	if (preset === CUSTOM) return Math.round(Math.round((customSeconds ?? 0) * 10) * 100);
	return MARK_READ_PRESETS.find((p) => p.value === preset)?.ms ?? 0;
}

/** "Save drafts every": the presets, in seconds. */
export const AUTOSAVE_PRESETS = [5, 10, 30, 60] as const;

export function autosavePreset(seconds: number | null): string {
	return seconds !== null && (AUTOSAVE_PRESETS as readonly number[]).includes(seconds) ? String(seconds) : CUSTOM;
}

export function autosaveSeconds(preset: string, customSeconds: number | null): number | null {
	return preset === CUSTOM ? customSeconds : Number(preset);
}
