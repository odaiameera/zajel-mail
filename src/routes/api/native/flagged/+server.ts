import type { RequestHandler } from './$types';
import { load } from '../../../(app)/flagged/+page.server';
import { answerList } from '../bridge';

/** A page of Starred: `page`, `pageSize`. */
export const GET: RequestHandler = (event) => answerList(event, load);
