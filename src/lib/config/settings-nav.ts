/**
 * Single source of truth for the settings menu. Adding or moving a page
 * means editing this file — never hardcode nav items in the layout
 * template.
 *
 * The menu is in four groups, each under a heading (review §11): Personal,
 * Organization, Intelligence, Privacy & data. Each page also lists what is
 * on it, by the words on its rows (and the words they used to have, so an
 * old name still finds a renamed setting), so the menu's search can find a
 * setting without knowing which page holds it.
 */

/** Something on a page that search can land on. `hash` is the section it is in. */
export interface SettingsTopic {
	label: string;
	hash?: string;
	/** Other words for it: what it used to be called, what people may type. */
	aliases?: string[];
}

export type SettingsGroupId = 'personal' | 'organization' | 'intelligence' | 'privacy';

export const SETTINGS_GROUPS: { id: SettingsGroupId; label: string }[] = [
	{ id: 'personal', label: 'Personal' },
	{ id: 'organization', label: 'Organization' },
	{ id: 'intelligence', label: 'Intelligence' },
	{ id: 'privacy', label: 'Privacy & data' }
];

export interface SettingsNavItem {
	slug: string;
	label: string;
	group: SettingsGroupId;
	/**
	 * Where the entry goes when that isn't a page of its own: Automations is,
	 * for now, the Scheduled jobs section of Assistant. One preference, one
	 * place; the entry is a way there.
	 */
	href?: string;
	topics: SettingsTopic[];
}

const topics = (hash: string | undefined, ...labels: string[]): SettingsTopic[] =>
	labels.map((label) => (hash ? { label, hash } : { label }));
const topic = (hash: string | undefined, label: string, ...aliases: string[]): SettingsTopic => ({
	label,
	...(hash && { hash }),
	aliases
});

export const SETTINGS_NAV: SettingsNavItem[] = [
	{
		slug: 'accounts',
		group: 'personal',
		label: 'Accounts',
		topics: [...topics('you', 'Photo', 'Name'), ...topics('mail-accounts', 'Mail accounts', 'Add account', 'Account color')]
	},
	{
		slug: 'appearance',
		group: 'personal',
		label: 'Appearance',
		topics: [
			topic(undefined, 'Theme', 'Dark mode', 'Light mode'),
			topic(undefined, 'Density', 'Comfortable', 'Standard', 'Compact', 'Row height'),
			topic(undefined, 'Reading pane', 'Preview pane')
		]
	},
	{
		slug: 'messages',
		group: 'personal',
		label: 'Messages & composer',
		topics: [
			...topics('inbox', 'Sort', 'Messages per page'),
			topic('inbox', 'Group related emails into a single conversation', 'Conversation view', 'Conversations', 'Threads', 'Threading'),
			topic('opening-mail', 'Mark as read', 'Mark as read after', 'Never automatically'),
			...topics('opening-mail', 'Remote images'),
			topic('trash', 'Empty Deleted Items', 'Empty Trash', 'Trash', 'Bin', 'Deleted Items'),
			topic('trash', 'Move sign-in codes after copying', 'Sign-in codes', 'Trash sign-in codes', 'Verification codes'),
			...topics('composer', 'Undo send', 'Font', 'Font size'),
			topic('composer', 'Save drafts every', 'Save drafts', 'Autosave', 'Auto-save'),
			...topics('more', 'Signatures', 'Out of office'),
			topic('more', 'Automatic replies', 'Vacation reply', 'Auto-reply')
		]
	},
	{
		slug: 'notifications',
		group: 'personal',
		label: 'Notifications',
		topics: [
			topic(undefined, 'Push', 'Browser notifications', 'Desktop notifications'),
			...topics(undefined, 'Devices', 'Folders'),
			...topics('calendar', 'Event reminders'),
			...topics('telegram', 'Telegram')
		]
	},

	{
		slug: 'folders-labels',
		group: 'organization',
		label: 'Folders & labels',
		topics: [...topics('folders', 'Folders'), ...topics('labels', 'Labels'), topic('rules', 'Rules', 'Filters', 'Mail rules')]
	},
	{
		slug: 'inbox-tabs',
		group: 'organization',
		label: 'Inbox tabs',
		topics: [
			topic('tabs', 'Show tabs', 'Categories', 'Important', 'Updates', 'Newsletters', 'Promotions'),
			topic('jev-heading', 'Automatic inbox sorting', 'Jev', 'Sorting', 'Let Jev sort new mail'),
			...topics('pinned-senders', 'Pinned senders'),
			...topics('spam-heading', 'Spam checks')
		]
	},
	{
		slug: 'calendar',
		group: 'organization',
		label: 'Calendar',
		topics: [topic(undefined, 'Week starts on', 'First day of the week')]
	},

	{
		slug: 'assistant',
		group: 'intelligence',
		label: 'Ask Zajel',
		topics: [
			topic('assistant', 'Provider', 'Assistant', 'Zajel AI'),
			...topics('assistant', 'Model'),
			topic('activity', 'Activity history', 'Activity'),
			topic('search', 'Intelligent search', 'Semantic search', 'Ollama')
		]
	},
	{
		slug: 'automations',
		group: 'intelligence',
		label: 'Automations',
		href: '/settings/assistant#jobs',
		topics: [topic(undefined, 'Scheduled jobs', 'Jobs', 'Recurring tasks', 'Automations')]
	},
	{
		slug: 'connectors',
		group: 'intelligence',
		label: 'Connectors',
		topics: [...topics('claude', 'Claude', 'Connector address', 'MCP'), ...topics('connected-apps', 'Connected apps')]
	},

	{
		slug: 'security',
		group: 'privacy',
		label: 'Security',
		topics: [
			...topics(undefined, 'Password'),
			topic(undefined, 'Authenticator app', 'Two-factor', '2FA', 'TOTP'),
			...topics(undefined, 'Recovery codes', 'Passkeys'),
			topic(undefined, 'Sessions', 'Signed-in devices')
		]
	},
	{
		slug: 'backup',
		group: 'privacy',
		label: 'Backup & reset',
		topics: [...topics('export', 'Export'), ...topics('import', 'Import'), ...topics('reset', 'Reset')]
	}
];

/** Where an entry of the menu goes. */
export function settingsHref(item: SettingsNavItem): string {
	return item.href ?? `/settings/${item.slug}`;
}

/** The menu's groups, in display order, each with its pages. */
export function groupedSettingsNav(): { id: SettingsGroupId; label: string; items: SettingsNavItem[] }[] {
	return SETTINGS_GROUPS.map((g) => ({ ...g, items: SETTINGS_NAV.filter((item) => item.group === g.id) }));
}

/** The page a path under /settings belongs to: itself, or the page it hangs off (/settings/messages/signatures). */
export function settingsPageFor(pathname: string): SettingsNavItem | null {
	const slug = pathname.match(/^\/settings\/([^/]+)/)?.[1];
	return SETTINGS_NAV.find((item) => item.slug === slug && !item.href) ?? null;
}

/**
 * Whether an entry is the one to mark as open. An entry that is a way into
 * another page (Automations) is marked while its section is what was asked
 * for, and the page it lives on isn't, so only one is marked at a time.
 */
export function isCurrentSettingsItem(item: SettingsNavItem, pathname: string, hash: string): boolean {
	const deep = SETTINGS_NAV.find((i) => i.href && i.href === `${pathname}${hash}`);
	if (item.href) return item === deep;
	return !deep && settingsPageFor(pathname)?.slug === item.slug;
}

export interface SettingsSearchResult {
	/** What matched: the page's name, or a setting on it. */
	label: string;
	/** The page it is on, when the match is a setting. */
	page?: string;
	/** The other name it was found by ("Conversation view"), when not its own. */
	alias?: string;
	href: string;
}

/**
 * What the menu's search finds: pages by name first, then settings by the
 * words on their rows or the other words they go by. Every word typed has
 * to be in the match.
 */
export function searchSettings(query: string): SettingsSearchResult[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	const matches = (text: string) => {
		const lower = text.toLowerCase();
		return words.every((word) => lower.includes(word));
	};
	const pages: SettingsSearchResult[] = [];
	const settings: SettingsSearchResult[] = [];
	for (const item of SETTINGS_NAV) {
		const href = settingsHref(item);
		if (matches(item.label)) pages.push({ label: item.label, href });
		const base = item.href ?? href;
		for (const t of item.topics) {
			const at = t.hash ? `${base.split('#')[0]}#${t.hash}` : base;
			const result: SettingsSearchResult = { label: t.label, page: item.label, href: at };
			if (matches(t.label)) settings.push(result);
			else {
				const alias = t.aliases?.find(matches);
				if (alias) settings.push({ ...result, alias });
			}
		}
	}
	return [...pages, ...settings];
}
