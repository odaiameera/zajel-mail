import type { Email } from '$lib/jmap/types';
import { renderEmailBodyHtml } from '$lib/utils/email-body';
import { prepareEmailForReading } from '$lib/utils/email-images';
import { parseListUnsubscribe, type UnsubInfo } from '$lib/utils/list-unsubscribe';
import { detectEmailVerificationCode, type DetectedCode } from '$lib/utils/otp';

/**
 * A message as the reading view shows it, worked out by the reading view's
 * own code, for an app that has no browser to run that code in.
 *
 * The web app prepares an open message in the page: which body parts to
 * show, every image pointed at the image proxy or at the message's own
 * parts (or blocked), the sign-in code, what unsubscribing offers. An app
 * that did the same in its own language would be a second, drifting copy of
 * the part that decides what a hostile message may load.
 */
export interface Reading {
	/**
	 * The body to put in a web view, without a document around it. Its images
	 * are addresses on this server (`/api/image-proxy?url=…`,
	 * `/api/email/<id>/attachment/<blobId>…`) or load nothing.
	 */
	html: string;
	/** Whether remote images were let through the proxy. */
	remoteAllowed: boolean;
	/** How many remote images were left out; the view offers to load them. */
	blockedRemote: number;
	/** The parts the body draws itself, so they aren't listed as attachments too. */
	inlineBlobIds: string[];
	/** The sign-in code found in the message, if it is that kind of message. */
	code: DetectedCode | null;
	/** What the List-Unsubscribe header offers. */
	unsubscribe: UnsubInfo;
}

export function readingOf(email: Email, remoteAllowed: boolean): Reading {
	const prepared = prepareEmailForReading(renderEmailBodyHtml(email), {
		emailId: email.id,
		attachments: email.attachments ?? [],
		remote: remoteAllowed ? 'proxy' : 'block'
	});
	return {
		html: prepared.html,
		remoteAllowed,
		blockedRemote: prepared.blockedRemote,
		inlineBlobIds: [...prepared.inlineBlobIds],
		code: '$draft' in email.keywords ? null : detectEmailVerificationCode(email),
		unsubscribe: parseListUnsubscribe(email['header:list-unsubscribe'], email['header:list-unsubscribe-post:asText'])
	};
}

/** Settings → Messages → "Auto-load remote images"; anything else is the default. */
export type ImagePolicy = 'never' | 'contacts_only' | 'always';

export function imagePolicy(value: unknown): ImagePolicy {
	return value === 'never' || value === 'always' ? value : 'contacts_only';
}

/**
 * The reading of one message under the image setting, as the reading view
 * decides it: always, never, or only for a sender in the address book.
 * `asked` is "Load images" on the banner, for that message alone. The
 * address book is only looked at when it would change something.
 */
export async function readingUnder(
	email: Email,
	policy: ImagePolicy,
	asked: boolean,
	isContact: (address: string) => Promise<boolean>
): Promise<Reading> {
	const blocked = readingOf(email, false);
	if (blocked.blockedRemote === 0) return blocked;
	const sender = email.from?.[0]?.email?.trim().toLowerCase() ?? '';
	const allowed = asked || policy === 'always' || (policy === 'contacts_only' && !!sender && (await isContact(sender)));
	return allowed ? readingOf(email, true) : blocked;
}
