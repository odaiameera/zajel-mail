import type { RequestHandler } from './$types';
import { answerLoad } from '../bridge';

/**
 * What the app is drawn around: the active account's mailboxes and labels,
 * the linked accounts with their unread counts, and the preferences. The
 * (app) layout's load, as JSON.
 */
export const GET: RequestHandler = (event) => answerLoad(event, (shell) => shell);
