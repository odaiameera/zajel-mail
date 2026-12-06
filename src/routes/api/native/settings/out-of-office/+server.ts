import type { RequestHandler } from './$types';
import { load } from '../../../../(app)/settings/messages/out-of-office/+page.server';
import { answerLoad, runLoad } from '../../bridge';

/** The out-of-office reply, whether it is running, and the latest replies sent. */
export const GET: RequestHandler = (event) => answerLoad(event, () => runLoad(load, event));
