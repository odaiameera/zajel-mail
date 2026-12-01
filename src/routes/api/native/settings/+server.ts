import type { RequestHandler } from './$types';
import { load } from '../../../(app)/settings/+layout.server';
import { loadJson } from '../bridge.server';

/** Every preference the settings pages show, as the settings layout loads them. */
export const GET: RequestHandler = (event) => loadJson(event, load);
