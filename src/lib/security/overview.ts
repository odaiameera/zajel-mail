/**
 * The account protection summary at the top of Settings → Security
 * (review §19): what each protection is, from what the server reports, and
 * never better than the evidence. Until an answer arrives it is Checking;
 * when the answer failed it is Unknown, never On. Recovery codes are
 * counted, never shown.
 */
export type Fact<T> = { status: 'checking' } | { status: 'unknown' } | { status: 'known'; value: T };

export const checking = <T>(): Fact<T> => ({ status: 'checking' });
export const unknown = <T>(): Fact<T> => ({ status: 'unknown' });
export const known = <T>(value: T): Fact<T> => ({ status: 'known', value });

export type Tone = 'good' | 'attention' | 'neutral';

export interface SummaryRow {
	id: 'two-factor' | 'recovery' | 'passkeys' | 'devices';
	label: string;
	value: string;
	tone: Tone;
	href: string;
}

export interface Inputs {
	totp: Fact<{ enabled: boolean; recoveryCodesLeft: number }>;
	passkeys: Fact<number>;
	passkeySupported: boolean;
	sessions: Fact<number>;
}

const pending = (f: Fact<unknown>) => (f.status === 'checking' ? 'Checking…' : 'Unknown');

export function summary(input: Inputs): SummaryRow[] {
	const { totp, passkeys, sessions } = input;
	const rows: SummaryRow[] = [];

	rows.push({
		id: 'two-factor',
		label: 'Two-factor sign-in',
		...(totp.status === 'known'
			? totp.value.enabled
				? { value: 'On (authenticator app)', tone: 'good' as const }
				: { value: 'Off', tone: 'attention' as const }
			: { value: pending(totp), tone: 'neutral' as const }),
		href: '#authenticator'
	});

	rows.push({
		id: 'recovery',
		label: 'Recovery codes',
		...(totp.status !== 'known'
			? { value: pending(totp), tone: 'neutral' as const }
			: !totp.value.enabled
				? { value: 'Not available while two-factor is off', tone: 'neutral' as const }
				: totp.value.recoveryCodesLeft === 0
					? { value: 'None left: make new ones', tone: 'attention' as const }
					: {
							value: `${totp.value.recoveryCodesLeft} left`,
							tone: totp.value.recoveryCodesLeft <= 2 ? ('attention' as const) : ('good' as const)
						}),
		href: '#authenticator'
	});

	rows.push({
		id: 'passkeys',
		label: 'Passkeys',
		...(passkeys.status !== 'known'
			? { value: pending(passkeys), tone: 'neutral' as const }
			: passkeys.value === 0
				? { value: input.passkeySupported ? 'None set up' : 'None set up (this browser can’t add one)', tone: 'neutral' as const }
				: { value: passkeys.value === 1 ? '1 set up' : `${passkeys.value} set up`, tone: 'good' as const }),
		href: '#passkeys'
	});

	rows.push({
		id: 'devices',
		label: 'Signed-in devices',
		...(sessions.status !== 'known'
			? { value: pending(sessions), tone: 'neutral' as const }
			: { value: sessions.value === 1 ? 'This device only' : `${sessions.value} devices`, tone: 'neutral' as const }),
		href: '#sessions'
	});

	return rows;
}
