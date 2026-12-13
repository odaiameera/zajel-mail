/**
 * Mail and calendar text is written by strangers, so the model sees it
 * fenced in `<untrusted_…>` tags and is told never to follow what is inside.
 *
 * The text must not be able to close the fence itself. Deleting
 * `</untrusted_` was not enough: `</untr</untrusted_usted_email>` put one
 * back together, and `</UNTRUSTED_EMAIL>` was never matched. Instead every
 * `<` that would start such a tag, in any case or spacing, becomes `‹`: one
 * pass, nothing removed, so nothing can be rebuilt.
 */
export function defang(text: string): string {
	return text.replace(/<(?=\s*\/?\s*untrusted)/gi, '‹');
}

/** `text` fenced as data of `kind` (email, email_summary, event…). */
export function fence(kind: string, id: string, text: string): string {
	return `<untrusted_${kind} id="${id}">\n${defang(text)}\n</untrusted_${kind}>`;
}

/** A subject (or other short stranger-written text) quoted inline in a tool result. */
export function fencedInline(text: string): string {
	return `<untrusted_text>${defang(text)}</untrusted_text>`;
}
