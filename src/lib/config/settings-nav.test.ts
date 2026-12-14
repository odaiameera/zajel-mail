import { describe, expect, it } from 'vitest';
import { SETTINGS_NAV, groupedSettingsNav, isCurrentSettingsItem, searchSettings, settingsHref, settingsPageFor } from './settings-nav';

describe('the settings menu', () => {
	it('has the eleven pages, and Automations, in four named groups', () => {
		expect(groupedSettingsNav().map((g) => [g.label, g.items.map((item) => item.label)])).toEqual([
			['Personal', ['Accounts', 'Appearance', 'Messages & composer', 'Notifications']],
			['Organization', ['Folders & labels', 'Inbox tabs', 'Calendar']],
			['Intelligence', ['Assistant', 'Automations', 'Connectors']],
			['Privacy & data', ['Security', 'Backup & reset']]
		]);
	});

	it('takes Automations to Scheduled jobs in Assistant, not to a second copy', () => {
		const automations = SETTINGS_NAV.find((item) => item.slug === 'automations')!;
		expect(settingsHref(automations)).toBe('/settings/assistant#jobs');
		const assistant = SETTINGS_NAV.find((item) => item.slug === 'assistant')!;
		expect(assistant.topics.map((t) => t.label)).not.toContain('Scheduled jobs');
	});

	it('marks one entry as open: Automations on its section, Assistant otherwise', () => {
		const item = (slug: string) => SETTINGS_NAV.find((i) => i.slug === slug)!;
		expect(isCurrentSettingsItem(item('automations'), '/settings/assistant', '#jobs')).toBe(true);
		expect(isCurrentSettingsItem(item('assistant'), '/settings/assistant', '#jobs')).toBe(false);
		expect(isCurrentSettingsItem(item('assistant'), '/settings/assistant', '')).toBe(true);
		expect(isCurrentSettingsItem(item('automations'), '/settings/assistant', '')).toBe(false);
		expect(isCurrentSettingsItem(item('messages'), '/settings/messages/signatures', '')).toBe(true);
	});

	it('no longer lists the pages that were folded into others', () => {
		const slugs = SETTINGS_NAV.map((item) => item.slug);
		for (const gone of [
			'account', 'signatures', 'composer', 'auto-reply', 'search', 'agent', 'import-export', 'reset',
			'folders', 'labels', 'rules', 'jev'
		]) {
			expect(slugs).not.toContain(gone);
		}
	});

	it('knows which page a path under it belongs to', () => {
		expect(settingsPageFor('/settings/messages')?.slug).toBe('messages');
		expect(settingsPageFor('/settings/messages/signatures')?.slug).toBe('messages');
		expect(settingsPageFor('/settings')).toBeNull();
		expect(settingsPageFor('/settings/nowhere')).toBeNull();
	});
});

describe('searching the settings', () => {
	it('finds a page by its name', () => {
		expect(searchSettings('appear')).toEqual([{ label: 'Appearance', href: '/settings/appearance' }]);
	});

	it('finds a setting by the words on its row, and says which page and section it is on', () => {
		expect(searchSettings('undo')).toEqual([
			{ label: 'Undo send', page: 'Messages & composer', href: '/settings/messages#composer' }
		]);
		expect(searchSettings('signatures')).toContainEqual({
			label: 'Signatures',
			page: 'Messages & composer',
			href: '/settings/messages#more'
		});
	});

	it('wants every word typed, in any case, and finds nothing for nothing', () => {
		expect(searchSettings('SEND undo').map((r) => r.label)).toEqual(['Undo send']);
		expect(searchSettings('undo zebra')).toEqual([]);
		expect(searchSettings('   ')).toEqual([]);
	});

	it('finds a renamed setting by its old name, and says so', () => {
		expect(searchSettings('conversation view')).toEqual([
			{
				label: 'Group related emails into a single conversation',
				page: 'Messages & composer',
				alias: 'Conversation view',
				href: '/settings/messages#inbox'
			}
		]);
		expect(searchSettings('trash').map((r) => r.label)).toEqual(['Empty Deleted Items', 'Move sign-in codes after copying']);
	});

	it('finds Scheduled jobs, under Automations, in Assistant', () => {
		expect(searchSettings('scheduled jobs')).toEqual([
			{ label: 'Scheduled jobs', page: 'Automations', href: '/settings/assistant#jobs' }
		]);
		expect(searchSettings('automations')[0]).toEqual({ label: 'Automations', href: '/settings/assistant#jobs' });
	});

	it('lists pages before settings', () => {
		const results = searchSettings('calendar');
		expect(results[0]).toEqual({ label: 'Calendar', href: '/settings/calendar' });
	});
});
