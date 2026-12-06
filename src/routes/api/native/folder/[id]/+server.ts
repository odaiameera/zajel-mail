import type { RequestHandler } from './$types';
import { load } from '../../../../(app)/folder/[id]/+page.server';
import { answerList } from '../../bridge';

/** A page of a folder or a label: `page`, `pageSize`, `filter`. */
export const GET: RequestHandler = (event) => answerList(event, load);
