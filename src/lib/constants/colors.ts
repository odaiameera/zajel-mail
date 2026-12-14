/**
 * Curated 20-color palette for folder and label swatches. Each color has a
 * display name (shown next to "Color:" in the create/edit modal header) and
 * a hex value stored in user-state meta. The first row matches the brand
 * accent so the default selection feels continuous with the rest of the UI.
 */
export type LabelColor = {
	name: string;
	hex: string;
};

export const LABEL_COLORS: LabelColor[] = [
	{ name: 'Lavender', hex: '#A78BFA' },
	{ name: 'Rose', hex: '#F9A8D4' },
	{ name: 'Coral', hex: '#FB7185' },
	{ name: 'Amber', hex: '#FBBF24' },
	{ name: 'Sand', hex: '#D6B28A' },

	{ name: 'Violet', hex: '#8B5CF6' },
	{ name: 'Fuchsia', hex: '#D946EF' },
	{ name: 'Crimson', hex: '#E11D48' },
	{ name: 'Orange', hex: '#F97316' },
	{ name: 'Taupe', hex: '#A8A29E' },

	{ name: 'Blue', hex: '#3B82F6' },
	{ name: 'Sky', hex: '#0EA5E9' },
	{ name: 'Teal', hex: '#14B8A6' },
	{ name: 'Emerald', hex: '#10B981' },
	{ name: 'Lime', hex: '#84CC16' },

	{ name: 'Indigo', hex: '#4F46E5' },
	{ name: 'Cyan', hex: '#06B6D4' },
	{ name: 'Pine', hex: '#047857' },
	{ name: 'Forest', hex: '#166534' },
	{ name: 'Olive', hex: '#65A30D' }
];

export const DEFAULT_LABEL_COLOR: LabelColor = LABEL_COLORS[5];

/**
 * Muted colours for folders and labels (review §8): quiet enough not to
 * compete with the mail beside them in the sidebar, and still told apart
 * on both themes. Offered first in the folder and label dialogs; a new
 * folder starts on the first. Colours people already chose are kept.
 */
export const MUTED_COLORS: LabelColor[] = [
	{ name: 'Mist', hex: '#6EA8FE' },
	{ name: 'Lavender', hex: '#A78BFA' },
	{ name: 'Mint', hex: '#50C9A3' },
	{ name: 'Honey', hex: '#E6B566' },
	{ name: 'Blush', hex: '#E8879C' },
	{ name: 'Lagoon', hex: '#62BED0' },
	{ name: 'Slate', hex: '#93A1B5' }
];

export const DEFAULT_FOLDER_COLOR: LabelColor = MUTED_COLORS[0];

/**
 * The colours handed out when nobody has picked one: the saturated mid-tones
 * that still read as a dot or a chip on both themes (no pastels, which wash
 * out on white, and no near-blacks, which vanish on the dark theme). Ordered
 * so neighbours differ in hue.
 */
export const AUTO_LABEL_COLORS: LabelColor[] = [
	'Blue', 'Orange', 'Violet', 'Emerald', 'Crimson', 'Sky', 'Amber',
	'Fuchsia', 'Teal', 'Indigo', 'Lime', 'Coral', 'Cyan'
].map((name) => LABEL_COLORS.find((c) => c.name === name)!);

/**
 * A stable automatic colour for `seed` (a mailbox id), skipping any hex in
 * `taken` so labels shown together don't share one. The same seed lands on
 * the same colour every time unless an earlier label already holds it.
 */
export function autoLabelColor(seed: string, taken: ReadonlySet<string> = new Set()): LabelColor {
	let h = 5381;
	for (const ch of seed) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
	const n = AUTO_LABEL_COLORS.length;
	for (let i = 0; i < n; i++) {
		const c = AUTO_LABEL_COLORS[(h + i) % n];
		if (!taken.has(c.hex.toLowerCase())) return c;
	}
	return AUTO_LABEL_COLORS[h % n];
}

export function colorByHex(hex: string): LabelColor {
	const match = [...MUTED_COLORS, ...LABEL_COLORS].find((c) => c.hex.toLowerCase() === hex.toLowerCase());
	return match ?? { name: 'Custom', hex };
}
