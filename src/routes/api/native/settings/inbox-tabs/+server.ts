import type { RequestHandler } from './$types';
import { load } from '../../../../(app)/settings/inbox-tabs/+page.server';
import { loadJson } from '../../bridge.server';

/** Inbox tabs and Jev for each linked account: switches, sender pins and the month's use. */
export const GET: RequestHandler = (event) => loadJson(event, load);
