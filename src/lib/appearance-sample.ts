import type { Email } from '$lib/jmap/types';

/**
 * The made-up mail the Appearance preview draws with the real list rows.
 * Fictional people and reserved domains; nothing here is fetched, opened or
 * marked read (the preview is inert).
 */
const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

function sample(e: { id: string; name: string; email: string; subject: string; preview: string; minutesAgo: number; unread?: boolean; flagged?: boolean; attachment?: boolean }): Email {
	return {
		id: e.id,
		threadId: `t-${e.id}`,
		blobId: `b-${e.id}`,
		mailboxIds: { 'sample-inbox': true },
		keywords: { ...(e.unread ? {} : { $seen: true }), ...(e.flagged ? { $flagged: true } : {}) },
		from: [{ name: e.name, email: e.email }],
		to: [{ name: 'You', email: 'you@example.test' }],
		cc: [],
		subject: e.subject,
		preview: e.preview,
		receivedAt: at(e.minutesAgo),
		sentAt: at(e.minutesAgo),
		hasAttachment: !!e.attachment,
		size: 4000
	} as unknown as Email;
}

export const SAMPLE_EMAILS: Email[] = [
	sample({ id: 'sample-1', name: 'Mira Sato', email: 'mira@northwind.example', subject: 'Design review notes', preview: 'The two open questions are the empty state and the colour of the unread marker.', minutesAgo: 12, unread: true }),
	sample({ id: 'sample-2', name: 'Sahil Airways', email: 'bookings@sahil-air.example', subject: 'تأكيد الحجز — Flight 204', preview: 'تم تأكيد حجزك على الرحلة 204. Your booking reference is ZJ4K2Q.', minutesAgo: 70, unread: true }),
	sample({ id: 'sample-3', name: 'Ortega Studio', email: 'billing@ortega-studio.example', subject: 'Invoice INV-2048', preview: 'Please find the invoice attached. Payment is due within 30 days.', minutesAgo: 190, attachment: true }),
	sample({ id: 'sample-4', name: 'Priya Raman', email: 'priya@lumen.example', subject: 'Lunch on Thursday?', preview: 'Are you free for lunch on Thursday? The new place on the corner finally opened.', minutesAgo: 1500, flagged: true })
];

/** The one the preview shows open, so the selected row and the reader are both there to see. */
export const SAMPLE_OPEN_ID = 'sample-4';
