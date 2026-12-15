import { describe, expect, it } from 'vitest';
import { rowLabel } from './row-label';

const base = { unread: false, who: 'Mira Sato', subject: 'Design review notes', when: '9:41 AM' };

describe('rowLabel', () => {
	it('says Unread first, once, and only for an unread row', () => {
		expect(rowLabel({ ...base, unread: true })).toBe('Unread, Mira Sato, Design review notes, 9:41 AM');
		expect(rowLabel(base)).toBe('Mira Sato, Design review notes, 9:41 AM');
		expect(rowLabel({ ...base, unread: true }).match(/unread/gi)).toHaveLength(1);
	});

	it('adds the states the row shows, after who, what and when', () => {
		expect(
			rowLabel({ ...base, who: 'Daniel, me', messageCount: 3, hasDraft: true, hasAttachment: true, starred: true, labels: ['Work', 'Travel'] })
		).toBe('Daniel, me, Design review notes, 9:41 AM, 3 messages, draft, has attachment, starred, labels Work and Travel');
		expect(rowLabel({ ...base, returns: 'today 5:00 PM', labels: ['Work'] })).toBe(
			'Mira Sato, Design review notes, 9:41 AM, snoozed, returns today 5:00 PM, label Work'
		);
	});

	it('names a message without a subject, and keeps Arabic as written', () => {
		expect(rowLabel({ ...base, subject: '  ' })).toBe('Mira Sato, (no subject), 9:41 AM');
		expect(rowLabel({ unread: true, who: 'نور الهدى', subject: 'موعد الاجتماع — Flight 204', when: 'Yesterday' })).toBe(
			'Unread, نور الهدى, موعد الاجتماع — Flight 204, Yesterday'
		);
	});

	it('says one message count only for a conversation', () => {
		expect(rowLabel({ ...base, messageCount: 1 })).toBe('Mira Sato, Design review notes, 9:41 AM');
	});
});
