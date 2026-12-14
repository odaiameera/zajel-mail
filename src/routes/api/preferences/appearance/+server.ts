import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { writePreferences } from '$lib/server/preferences';
import { ACCENTS, MOTIONS, PANE_POSITIONS, PREVIEW_LINES, TEXT_SIZES, panePrefs } from '$lib/appearance';

/**
 * The finer choices of Settings → Appearance, in one request: accent,
 * preview lines (null follows the density), the pane's position, sender
 * pictures and logos, separators, text size and motion. Theme, density and
 * the pane on or off keep their own endpoints. Each value is checked; one
 * left out stays as it is.
 */
export const POST: RequestHandler = async ({ request, locals, cookies }) => {
	if (!locals.user) error(401, 'Not signed in');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body || typeof body !== 'object') return json({ error: 'Invalid body' }, { status: 400 });

	const patch: Record<string, string | undefined> = {};
	const bad = (field: string) => json({ error: `invalid ${field}` }, { status: 400 });

	if (body.accent !== undefined) {
		if (!ACCENTS.some((a) => a.id === body.accent)) return bad('accent');
		patch.accent = body.accent as string;
	}
	if (body.previewLines !== undefined) {
		if (body.previewLines === null) patch.preview_lines = undefined;
		else if ((PREVIEW_LINES as readonly unknown[]).includes(body.previewLines)) patch.preview_lines = String(body.previewLines);
		else return bad('previewLines');
	}
	if (body.pane !== undefined) {
		if (!(PANE_POSITIONS as readonly unknown[]).includes(body.pane)) return bad('pane');
		const { reading_pane, pane_position } = panePrefs(body.pane as (typeof PANE_POSITIONS)[number]);
		patch.reading_pane = reading_pane;
		// Hidden keeps where the pane was, so turning it back on from the list
		// brings it back there.
		if (pane_position) patch.pane_position = pane_position;
	}
	for (const [field, key] of [['avatars', 'show_avatars'], ['externalLogos', 'external_logos'], ['separators', 'row_separators']] as const) {
		if (body[field] === undefined) continue;
		if (typeof body[field] !== 'boolean') return bad(field);
		patch[key] = body[field] ? 'on' : 'off';
	}
	if (body.textSize !== undefined) {
		if (!TEXT_SIZES.some((t) => t.id === body.textSize)) return bad('textSize');
		patch.text_size = body.textSize as string;
	}
	if (body.motion !== undefined) {
		if (!(MOTIONS as readonly unknown[]).includes(body.motion)) return bad('motion');
		patch.motion = body.motion as string;
	}
	if (Object.keys(patch).length === 0) return json({ error: 'Nothing to change' }, { status: 400 });

	writePreferences(locals.user.id, patch, cookies);
	return json({ success: true });
};
