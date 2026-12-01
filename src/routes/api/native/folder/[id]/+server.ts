import type { RequestHandler } from './$types';
import { load } from '../../../../(app)/folder/[id]/+page.server';
import { loadJson } from '../../bridge.server';

/** A page of a folder's or a label's mail, with its reminders and send times. */
export const GET: RequestHandler = (event) => loadJson(event, load);
