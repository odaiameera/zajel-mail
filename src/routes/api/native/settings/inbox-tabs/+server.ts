import type { RequestHandler } from './$types';
import { load } from '../../../../(app)/settings/inbox-tabs/+page.server';
import { answerLoad, runLoad } from '../../bridge';

/** Inbox tabs, Jev and sender pins for each linked account: the page's load. */
export const GET: RequestHandler = (event) =>
	answerLoad(event, (shell) => runLoad(load, event, { parent: async () => shell }));
