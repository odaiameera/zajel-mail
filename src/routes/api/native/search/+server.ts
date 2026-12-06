import type { RequestHandler } from './$types';
import { load } from '../../../(app)/search/+page.server';
import { answerList } from '../bridge';

/** A page of search results: `q`, `page`, `pageSize`. */
export const GET: RequestHandler = (event) => answerList(event, load);
