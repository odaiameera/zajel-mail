import { PREFERENCES, type PrefKey } from '$lib/preference-keys';

/**
 * What a backup file holds, grouped for reading (Settings → Backup & reset).
 * Built from the export's own list (PREFERENCES), so it can't drift from
 * what Export writes: a test checks every key is here exactly once.
 */
export const BACKUP_GROUPS: { label: string; keys: PrefKey[] }[] = [
	{
		label: 'Appearance',
		keys: [
			'theme', 'accent', 'density', 'preview_lines', 'reading_pane', 'pane_position',
			'show_avatars', 'external_logos', 'row_separators', 'text_size', 'motion'
		]
	},
	{ label: 'Reading and lists', keys: ['default_sort', 'defaultPageSize', 'conversations', 'mark_read_delay', 'auto_load_images'] },
	{ label: 'Composer', keys: ['composer_font', 'composer_font_size', 'autosave_interval', 'undo_send_seconds'] },
	{ label: 'Deleted mail', keys: ['trash_retention_days', 'otp_trash_after_copy'] },
	{ label: 'Notifications', keys: ['notifications', 'notification_folders', 'notify_calendar_events', 'notify_event_reminders'] },
	{ label: 'Calendar', keys: ['calendar_week_start', 'calendar_view'] },
	{
		label: 'Out of office',
		keys: ['auto_reply_enabled', 'auto_reply_subject', 'auto_reply_body', 'auto_reply_from', 'auto_reply_until', 'auto_reply_tz']
	},
	{ label: 'Sidebar', keys: ['folder_expanded'] }
];

/** What a backup leaves out, as the backup page has always said. */
export const NOT_IN_BACKUP = [
	'Your name and photo',
	'Linked mail accounts',
	'Sign-in and security',
	'Signatures',
	'Rules',
	'Folder and label colours',
	'Jev, Assistant and search settings',
	'Telegram',
	'Scheduled jobs'
];

export function describeKey(key: PrefKey): string {
	return PREFERENCES.find((p) => p.key === key)?.description ?? key;
}
