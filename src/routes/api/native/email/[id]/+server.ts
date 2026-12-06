import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { load } from '../../../../(app)/email/[id]/+page.server';
import { createClient, fetchSession } from '$lib/jmap/auth';
import { getEmailDetail } from '$lib/jmap/email';
import type { OpenThread } from '$lib/jmap/threads';
import type { Email } from '$lib/jmap/types';
import { senderInContacts } from '$lib/server/trust-sender';
import { loadJson } from '../../bridge.server';
import { imagePolicy, readingUnder, type Reading } from '../reading.server';

type PageEvent = Parameters<typeof load>[0];

/**
 * An open message, as the message page loads it (`email`, and `thread` when
 * it is one of a conversation), with `reading`: each message the answer
 * carries in full, prepared the way the reading view prepares it.
 *
 *   ?load=1     load this message's remote images whatever the setting says
 *               ("Load images" on the banner; this message only)
 *   ?single=1   this message alone, without its conversation: for opening
 *               one more message of a conversation that is already open
 */
export const GET: RequestHandler = (event) =>
	loadJson(event, async (pageEvent: PageEvent) => {
		const { locals, params, url } = event;
		if (!locals.auth) error(401, 'Not signed in');
		const auth = locals.auth;
		const client = createClient(auth);

		const { email, thread }: { email: Email; thread: OpenThread | null } =
			url.searchParams.get('single') === '1'
				? { email: await getEmailDetail(client, auth.accountId, params.id), thread: null }
				: ((await load(pageEvent)) as { email: Email; thread: OpenThread | null });

		const shell = (await pageEvent.parent()) as { autoLoadImages?: unknown };
		const policy = imagePolicy(shell.autoLoadImages);
		const asked = url.searchParams.get('load') === '1';

		// One look in the address book per sender, and only if a message of
		// theirs has remote images to decide about. Not being able to tell
		// is "not a contact": a failure never loads a tracker.
		const contacts = new Map<string, Promise<boolean>>();
		const isContact = (address: string) => {
			let known = contacts.get(address);
			if (!known) {
				known = fetchSession(auth)
					.then((session) => senderInContacts(client, session, address))
					.then((found) => found === true)
					.catch(() => false);
				contacts.set(address, known);
			}
			return known;
		};

		const whole: Email[] = [email, ...Object.values(thread?.details ?? {}).filter((detail) => detail.id !== email.id)];
		const reading: Record<string, Reading> = {};
		await Promise.all(
			whole.map(async (message) => {
				reading[message.id] = await readingUnder(message, policy, asked && message.id === params.id, isContact);
			})
		);
		return { email, thread, reading };
	});
