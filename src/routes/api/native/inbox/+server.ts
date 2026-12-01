import type { RequestHandler } from './$types';
import { load } from '../../../(app)/inbox/+page.server';
import { loadJson } from '../bridge.server';

/**
 * A page of the Inbox, as the Inbox page loads it: `page`, `pageSize`,
 * `filter`, and `category` for one tab's mail when the account has tabs on.
 */
export const GET: RequestHandler = (event) => loadJson(event, load);
