import { describe, expect, it } from 'vitest';
import { PREFERENCES } from '$lib/preference-keys';
import { BACKUP_GROUPS, describeKey } from './backup-summary';

describe('the backup summary', () => {
	it('lists every key the export writes, exactly once', () => {
		const listed = BACKUP_GROUPS.flatMap((g) => g.keys);
		expect(new Set(listed).size).toBe(listed.length);
		expect([...listed].sort()).toEqual(PREFERENCES.map((p) => p.key).sort());
	});

	it('describes each key in the export’s own words', () => {
		expect(describeKey('theme')).toBe('Light or dark theme');
		expect(describeKey('mark_read_delay')).toBe('Mark as read: when, or never');
	});
});
