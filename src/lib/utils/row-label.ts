/**
 * What a mail list row says to a screen reader, as the row link's name:
 * its state first, then who, what and when. Short on purpose. Nothing from
 * the message body goes in (a preview can open with a tracking address or
 * run to hundreds of characters); the row gives the tidied preview as its
 * description instead, and its buttons keep their own names.
 *
 * Unread is said here, once. The blue dot is the same fact for the eye; it
 * was a bare element with a tooltip, which Safari leaves out of the
 * accessibility tree, so no unread row said so.
 */
export interface RowLabelParts {
	unread: boolean;
	/** The sender line as the row shows it: a name, "Dana, me, Sam" or "To: Dana". */
	who: string;
	subject: string;
	/** The row's own date text: "9:41 AM", "Yesterday", "Nov 3". */
	when: string;
	/** Messages in the conversation, when it has more than one. */
	messageCount?: number;
	hasDraft?: boolean;
	hasAttachment?: boolean;
	starred?: boolean;
	/** Parked in Remind me later until this time (already in words). */
	returns?: string | null;
	/** Names of the labels on the row. */
	labels?: string[];
}

/** The words, in one place: the interface is English today, and this is all a translation would replace. */
export const ROW_LABEL_TEXT = {
	unread: 'Unread',
	noSubject: '(no subject)',
	messages: (n: number) => `${n} messages`,
	draft: 'draft',
	attachment: 'has attachment',
	starred: 'starred',
	returns: (when: string) => `snoozed, returns ${when}`,
	labels: (names: string[]) => (names.length === 1 ? `label ${names[0]}` : `labels ${names.join(' and ')}`)
};

export function rowLabel(p: RowLabelParts, text = ROW_LABEL_TEXT): string {
	const parts: string[] = [];
	if (p.unread) parts.push(text.unread);
	if (p.who.trim()) parts.push(p.who.trim());
	parts.push(p.subject.trim() || text.noSubject);
	if (p.when.trim()) parts.push(p.when.trim());
	if (p.messageCount && p.messageCount > 1) parts.push(text.messages(p.messageCount));
	if (p.hasDraft) parts.push(text.draft);
	if (p.hasAttachment) parts.push(text.attachment);
	if (p.starred) parts.push(text.starred);
	if (p.returns) parts.push(text.returns(p.returns));
	if (p.labels && p.labels.length > 0) parts.push(text.labels(p.labels));
	return parts.join(', ');
}
