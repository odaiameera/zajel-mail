import type { RequestHandler } from './$types';
import { load } from '../../../../(app)/settings/messages/out-of-office/+page.server';
import { loadJson } from '../../bridge.server';

/**
 * Out of office: what is saved, whether replies are going out now, and the
 * latest ones sent. Read from the app's own database, so it answers even
 * while a mail account is waiting for its password.
 */
export const GET: RequestHandler = (event) => loadJson(event, load, { shell: false });
