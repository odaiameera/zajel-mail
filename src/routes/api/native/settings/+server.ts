import type { RequestHandler } from './$types';
import { load } from '../../../(app)/settings/+layout.server';
import { answerLoad, runLoad } from '../bridge';

/** Every preference the settings pages show: the settings layout's load. */
export const GET: RequestHandler = (event) =>
	answerLoad(event, (shell) => runLoad(load, event, { parent: async () => shell }));
