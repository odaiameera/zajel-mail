import type { Cookies } from '@sveltejs/kit';
import { getPrefs, patchPrefs, clearPrefs } from './db/queries/app-prefs';
import { PREF_COOKIE_OPTIONS } from './prefs';
import { PREFERENCES, type PrefKey } from '$lib/preference-keys';
import { lookHint, readAppearance } from '$lib/appearance';

export type { PrefKey };

/**
 * Preferences, stored server-side and keyed to the webmail login.
 *
 * These used to be browser cookies, which meant they never followed anyone to
 * a second browser or device — and, because cookies ride along on every
 * request to the origin, that a long auto-reply body could quietly exceed the
 * ~4KB cookie cap and be dropped. They now live in `app_prefs.prefs`.
 *
 * Migration: read from SQLite, and if there is nothing stored yet but the
 * legacy cookies are present, import them once and delete them (as mail
 * rules once were from their own cookie). No flag day, and
 * nobody re-enters settings they had already chosen.
 */

/** Every preference key that now lives in SQLite. */
export const PREF_KEYS: readonly PrefKey[] = PREFERENCES.map((p) => p.key);

/**
 * Cookies from settings that no longer exist (the display name moved to its
 * own column; conversation view and single-key shortcuts were never built).
 * Deleted when seen, never imported.
 */
const RETIRED_COOKIES = ['display_name', 'conversation_view', 'keyboard_shortcuts'];

/**
 * Keys whose legacy cookie held a URL-encoded value (`setPrefEncoded` /
 * `setPrefJson`). Encoding was a cookie transport detail — SQLite stores the
 * raw string, so these are decoded exactly once, on import.
 */
const LEGACY_ENCODED: ReadonlySet<string> = new Set([
	'notification_folders',
	'auto_reply_subject',
	'auto_reply_body',
	'folder_expanded'
]);

/**
 * The one preference that also stays a cookie. `app.html` runs an inline
 * script before the page paints and adds `html.light` from it, which is what
 * stops a flash of the dark theme on a light-theme load. The cookie is a
 * render hint only — SQLite remains the source of truth and
 * {@link readPreferences} rewrites the cookie whenever the two disagree.
 */
export const RENDER_HINT_COOKIE = 'theme';

/**
 * The second render hint: accent, text size and motion, which the first
 * paint needs too (see lookHint). Empty when all are default.
 */
export const LOOK_HINT_COOKIE = 'look';

function syncLookHint(prefs: Record<string, string>, cookies: Cookies): void {
	const look = lookHint(readAppearance(prefs));
	if (look) {
		if (cookies.get(LOOK_HINT_COOKIE) !== look) cookies.set(LOOK_HINT_COOKIE, look, PREF_COOKIE_OPTIONS);
	} else if (cookies.get(LOOK_HINT_COOKIE) !== undefined) {
		cookies.delete(LOOK_HINT_COOKIE, { path: '/' });
	}
}

function importLegacyCookies(cookies: Cookies): Record<string, string> {
	const imported: Record<string, string> = {};
	for (const key of PREF_KEYS) {
		const raw = cookies.get(key);
		if (raw === undefined) continue;
		if (LEGACY_ENCODED.has(key)) {
			try {
				imported[key] = decodeURIComponent(raw);
			} catch {
				// Malformed percent-encoding — keep the raw value rather than drop
				// the setting entirely.
				imported[key] = raw;
			}
		} else {
			imported[key] = raw;
		}
	}
	return imported;
}

/**
 * Read this user's preferences, importing the legacy cookies on first call.
 *
 * Values are strings, deliberately: they are what the cookies held, so every
 * caller's existing `?? 'dark'` / `=== 'on'` / `parseInt` handling keeps
 * working unchanged.
 */
export function readPreferences(userId: string, cookies: Cookies): Record<string, string> {
	let prefs = getPrefs(userId);

	if (Object.keys(prefs).length === 0) {
		const legacy = importLegacyCookies(cookies);
		if (Object.keys(legacy).length > 0) {
			patchPrefs(userId, legacy);
			prefs = legacy;
		}
	}

	// Retire every migrated cookie, including on later loads — a second browser
	// may still be carrying its own copy, and leaving them set would let a stale
	// per-browser value shadow the stored one on the next import check.
	for (const key of [...PREF_KEYS, ...RETIRED_COOKIES]) {
		if (key === RENDER_HINT_COOKIE) continue;
		if (cookies.get(key) !== undefined) cookies.delete(key, { path: '/' });
	}

	// Keep the pre-paint theme hint honest on whatever browser this is.
	// No stored theme (Reset appearance on another browser) means the default:
	// a hint left over here would paint the old theme first, then flip.
	const theme = prefs[RENDER_HINT_COOKIE];
	if (theme) {
		if (cookies.get(RENDER_HINT_COOKIE) !== theme) cookies.set(RENDER_HINT_COOKIE, theme, PREF_COOKIE_OPTIONS);
	} else if (cookies.get(RENDER_HINT_COOKIE) !== undefined) {
		cookies.delete(RENDER_HINT_COOKIE, { path: '/' });
	}
	syncLookHint(prefs, cookies);

	return prefs;
}

/** Persist a preference patch. Pass `cookies` so the theme hint tracks it. */
export function writePreferences(
	userId: string,
	patch: Record<string, string | undefined>,
	cookies?: Cookies
): void {
	patchPrefs(userId, patch);
	if (!cookies) return;
	const theme = patch[RENDER_HINT_COOKIE];
	if (typeof theme === 'string') cookies.set(RENDER_HINT_COOKIE, theme, PREF_COOKIE_OPTIONS);
	else if (RENDER_HINT_COOKIE in patch) cookies.delete(RENDER_HINT_COOKIE, { path: '/' });
	if ('accent' in patch || 'text_size' in patch || 'motion' in patch) syncLookHint(getPrefs(userId), cookies);
}

/**
 * Whether sender logos may be looked up on other servers (Gravatar, BIMI)
 * for this login: Settings → Appearance → Sender logos. On unless switched
 * off; a store that can't be read doesn't stop pictures.
 */
export function externalLogosAllowed(userId: string): boolean {
	try {
		return getPrefs(userId).external_logos !== 'off';
	} catch {
		return true;
	}
}

/** Reset to defaults: drop the stored map and the theme hint with it. */
export function resetPreferences(userId: string, cookies: Cookies): void {
	clearPrefs(userId);
	for (const key of PREF_KEYS) cookies.delete(key, { path: '/' });
	cookies.delete(LOOK_HINT_COOKIE, { path: '/' });
}

/**
 * Flat snapshot for the settings export endpoint: the known preferences
 * only, so the file holds what the page lists and nothing an import would
 * drop.
 */
export function exportPreferences(userId: string): Record<string, string> {
	const prefs = getPrefs(userId);
	const out: Record<string, string> = {};
	for (const key of PREF_KEYS) if (typeof prefs[key] === 'string') out[key] = prefs[key];
	return out;
}

/** Restore an exported snapshot, ignoring keys this app doesn't recognise. */
export function importPreferences(
	userId: string,
	incoming: Record<string, unknown>,
	cookies?: Cookies
): void {
	const known = new Set<string>(PREF_KEYS);
	const patch: Record<string, string> = {};
	for (const [key, value] of Object.entries(incoming)) {
		if (known.has(key) && typeof value === 'string') patch[key] = value;
	}
	if (Object.keys(patch).length > 0) writePreferences(userId, patch, cookies);
}
