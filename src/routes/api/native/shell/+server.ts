import type { RequestHandler } from './$types';
import { appShell, loadJson } from '../bridge.server';

/**
 * What the app is drawn around: the active account's folders and labels with
 * their colours and icons, the linked accounts and their unread counts, and
 * the preferences every screen reads. The (app) layout's data, as it is.
 */
export const GET: RequestHandler = (event) => loadJson(event, () => appShell(event));
