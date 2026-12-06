import type { RequestHandler } from './$types';
import { load } from '../../../(app)/inbox/+page.server';
import { answerList } from '../bridge';

/** A page of the Inbox, or of one Inbox tab: `page`, `pageSize`, `filter`, `category`. */
export const GET: RequestHandler = (event) => answerList(event, load);
