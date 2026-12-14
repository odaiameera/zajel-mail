import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { beforeAll, describe, expect, it } from 'vitest';

process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), 'zajel-prefs-')), 'test.db');

import { getDb } from './db/index';
import { runMigrations } from './db/migrate';
import { getPrefs, patchPrefs } from './db/queries/app-prefs';
import { exportPreferences, importPreferences, PREF_KEYS, readPreferences } from './preferences';
import type { Cookies } from '@sveltejs/kit';

beforeAll(() => {
	runMigrations();
	getDb().prepare(`INSERT INTO app_user (id, email, password_hash) VALUES ('u1', 'u1@example.test', 'x')`).run();
	getDb().prepare(`INSERT INTO app_user (id, email, password_hash) VALUES ('u2', 'u2@example.test', 'x')`).run();
});

/** A browser's cookie jar, enough for readPreferences. */
function jar(initial: Record<string, string>) {
	const values = new Map(Object.entries(initial));
	const cookies = {
		get: (name: string) => values.get(name),
		set: (name: string, value: string) => void values.set(name, value),
		delete: (name: string) => void values.delete(name)
	} as unknown as Cookies;
	return { cookies, values };
}

describe('preference export and import', () => {
	it('round-trips the page size with the other preferences, and drops what it does not know', () => {
		importPreferences('u1', { theme: 'light', defaultPageSize: '25', mail_rules: '[]', bogus: 'x', density: 7 });
		expect(getPrefs('u1')).toEqual({ theme: 'light', defaultPageSize: '25' });
		expect(exportPreferences('u1')).toEqual({ theme: 'light', defaultPageSize: '25' });
	});
});

describe('export', () => {
	it('holds only the preferences an import accepts', () => {
		patchPrefs('u1', { stray: 'x', conversation_view: 'on', density: 'compact' });
		const exported = exportPreferences('u1');
		expect(exported).toMatchObject({ density: 'compact' });
		expect(Object.keys(exported).every((k) => (PREF_KEYS as readonly string[]).includes(k))).toBe(true);
	});
});

describe('the pre-paint theme hint', () => {
	it('is removed from another browser once no theme is stored (Reset appearance)', () => {
		patchPrefs('u2', { density: 'compact' });
		const phone = jar({ theme: 'light' });
		readPreferences('u2', phone.cookies);
		expect(phone.values.has('theme')).toBe(false);
	});

	it('follows the stored theme', () => {
		patchPrefs('u2', { theme: 'light' });
		const phone = jar({ theme: 'dark' });
		readPreferences('u2', phone.cookies);
		expect(phone.values.get('theme')).toBe('light');
	});
});
