import type { RequestHandler } from './$types';
import { load } from '../../../(app)/search/+page.server';
import { loadJson } from '../bridge.server';

/** A page of results for `q`, with the search read back as its tokens. */
export const GET: RequestHandler = (event) => loadJson(event, load);
