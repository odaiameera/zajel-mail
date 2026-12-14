/**
 * The list row's preview line, tidied for reading.
 *
 * Works on the derived preview only — the `preview` the mail server already
 * extracts from the message as plain text — and never on the stored body or
 * the raw source. Each rule removes only what is almost certainly padding or
 * leaked markup; anything doubtful is left exactly as it was. If tidying
 * leaves nothing, the original text (with whitespace collapsed) is shown.
 */

/**
 * Invisible characters marketing mail repeats to pad the preheader, so the
 * inbox preview shows nothing after it: combining grapheme joiner, zero-width
 * space and non-joiner, word joiner, BOM, soft hyphen, Mongolian vowel
 * separator and the blank braille cell. The zero-width JOINER is left out on
 * purpose: emoji sequences are built with it. A single non-joiner between
 * letters (Persian, Arabic) is never touched: only runs of three or more
 * count as padding.
 */
const PAD_CHAR = '[\\u034F\\u200B\\u200C\\u2060\\uFEFF\\u00AD\\u180E\\u2800]';
// Every repetition has to consume a padding character, so the match is
// linear: optional whitespace on both sides of each one (the obvious way to
// write it) backtracks exponentially on a long run of plain spaces.
const PADDING = new RegExp(`${PAD_CHAR}(?:[\\s\\u00A0]*${PAD_CHAR}){2,}`, 'g');

/** `<style>` elements, closed or (when the preview was cut off inside one) not. */
const STYLE_ELEMENT = /<style\b[^>]*>[\s\S]*?(?:<\/style\s*>|$)/gi;

/** CSS at-rules with one level of nested rules, e.g. `@media (…) { .a { … } }`. */
const AT_RULE = /@(?:media|supports|font-face|import|page|-?(?:webkit-|moz-)?keyframes)\b[^{}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi;

/**
 * A plain CSS rule: a selector (class, id, element, attribute, pseudo-class,
 * combinators and commas, nothing else) and a block. Only removed when the
 * block declares a real CSS property, so prose or code that happens to use
 * braces survives.
 */
// One compound selector, then more joined by a mandatory combinator or
// space: each part has exactly one way to match, which keeps this linear.
const COMPOUND = String.raw`(?:[a-zA-Z*][\w-]*|[.#][\w-]+)(?:[.#][\w-]+)*(?:\[[^\]{}]*\])*(?::{1,2}[\w-]+(?:\([^()]*\))?)*`;
const SELECTOR = String.raw`${COMPOUND}(?:(?:\s*[,>+~]\s*|\s+)${COMPOUND})*`;
// The selector right before a block: from the start of the preview, or
// after a space or a stray closing brace.
const SELECTOR_AT_START = new RegExp(`(^|[\\s}])(${SELECTOR})\\s*$`);
const SELECTOR_AFTER_LEAD = new RegExp(`([\\s}])(${SELECTOR})\\s*$`);
/** How far before a block its selector is looked for; no stylesheet rule's is longer. */
const MAX_SELECTOR = 300;
const CSS_PROPERTY =
	/(?:^|[;{\s])(?:-(?:webkit|moz|ms|o)-)?(?:mso|margin|padding|font|color|background|width|height|max|min|display|border|line|text|float|position|top|left|right|bottom|outline|vertical|letter|opacity|overflow|box|direction|visibility|z|word|white|align|justify|flex|grid)(?:-[a-z]+)*\s*:/i;

/**
 * Decorative separator runs: four or more of the same rule-drawing
 * characters standing as their own word ("======", "————", "* * * *" is left
 * alone). Single `=` in "x = y + 2", `==`/`===` in code and an ellipsis are
 * all too short to match.
 */
const DECOR = '[=\\-_*~#•·—–─━═▪■◆]';
const SEPARATOR_RUN = new RegExp(`(^|\\s)${DECOR}{4,}(?=\\s|$)`, 'g');
const DOT_RUN = /(^|\s)\.{5,}(?=\s|$)/g;

/** Punctuation that sits between a repeated subject and the text after it. */
const AFTER_SUBJECT = new RegExp(`^(?:[\\s:|•·]|${DECOR})*`);

/**
 * Sentences that only describe the email itself. Skipped when they open the
 * preview, so the first useful sentence is the one shown.
 */
const BOILERPLATE = [
	/^(?:to\s+)?(?:view|read|open|see)\s+(?:this|the)?\s*(?:e-?mail|message|newsletter)?\s*(?:in|on)\s+(?:your|a)?\s*(?:web\s*)?(?:browser|online|the\s+web)\b[.!:]?/i,
	/^(?:view|read)\s+(?:it\s+)?online\b[.!:]?/i,
	/^having\s+(?:trouble|problems)\s+(?:viewing|reading)\s+this\s+(?:e-?mail|message)\b[^.!?]*[.!?]?/i,
	/^(?:if\s+)?you\s+(?:can['’]?t|cannot|are\s+unable\s+to)\s+(?:see|view|read)\s+(?:this|the)\s+(?:e-?mail|message|images?)\b[^.!?]*[.!?]?/i
];

const collapse = (s: string) => s.replace(/[\s\u00A0]+/g, ' ').trim();

function wellFormed(s: string): string {
	const withMethod = s as string & { toWellFormed?: () => string };
	if (typeof withMethod.toWellFormed === 'function') return withMethod.toWellFormed();
	// Lone surrogates become U+FFFD, as String.prototype.toWellFormed does.
	return s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '�');
}

function stripLeadingSubject(text: string, subject: string): string {
	const s = collapse(subject);
	if (!s || !text.startsWith(s)) return text;
	const rest = text.slice(s.length);
	// Only a whole repeat: "Weekly digests are back" keeps "Weekly digest".
	if (rest && !/^[\s:|•·=\-—–_*~#]/.test(rest)) return text;
	return rest.replace(AFTER_SUBJECT, '');
}

/**
 * Remove each plain CSS rule whose block declares a real CSS property; keep
 * any other `selector { … }` (prose or code) as it was.
 *
 * Blocks are found first, and a selector is looked for only in the text
 * just before each one. One pattern for the whole rule tried a selector from
 * every word of the preview towards a brace that never closed, which took
 * time growing with the square of the preview's length (a third of a second
 * on ten thousand characters).
 */
function stripCssRules(text: string): string {
	let out = '';
	/** Text before this is in `out` already, or was removed. */
	let done = 0;
	/** Where the next rule may start: after the last one, as a global match resumes. */
	let from = 0;
	for (const m of text.matchAll(/\{([^{}]*)\}/g)) {
		const start = m.index;
		const end = start + m[0].length;
		let windowStart = Math.max(from, start - MAX_SELECTOR);
		if (windowStart > from) {
			// Cut inside a word: begin at the next space, never mid-selector.
			const space = text.slice(windowStart, start).search(/\s/);
			if (space < 0) continue;
			windowStart += space;
		}
		const selector = (windowStart === 0 ? SELECTOR_AT_START : SELECTOR_AFTER_LEAD).exec(text.slice(windowStart, start));
		if (!selector) continue;
		if (CSS_PROPERTY.test(m[1])) {
			// Keep the space or brace before the selector, as the rule's lead.
			out += text.slice(done, windowStart + selector.index + selector[1].length);
			done = end;
		}
		from = end;
	}
	return out + text.slice(done);
}

function stripBoilerplate(text: string): string {
	let out = text;
	for (let i = 0; i < 3; i++) {
		const rule = BOILERPLATE.find((re) => re.test(out));
		if (!rule) break;
		out = out.replace(rule, '').trimStart();
	}
	return out;
}

export function cleanPreview(raw: string | null | undefined, subject?: string | null): string {
	if (typeof raw !== 'string' || raw.length === 0) return '';
	const original = wellFormed(raw);
	const fallback = collapse(original.replace(PADDING, ' '));

	let text = stripCssRules(original.replace(STYLE_ELEMENT, ' ').replace(AT_RULE, ' ')).replace(PADDING, ' ');
	text = collapse(text);
	if (subject) text = stripLeadingSubject(text, subject);
	text = collapse(text.replace(SEPARATOR_RUN, '$1').replace(DOT_RUN, '$1'));
	text = collapse(stripBoilerplate(text));

	return text || fallback;
}
