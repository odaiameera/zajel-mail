import type { RequestHandler } from './$types';
import { load } from '../../../(app)/flagged/+page.server';
import { loadJson } from '../bridge.server';

/** A page of Starred: flagged mail from every folder but Trash and Junk. */
export const GET: RequestHandler = (event) => loadJson(event, load);
