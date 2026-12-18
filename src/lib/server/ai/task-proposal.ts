export interface TaskProposal {
	title: string;
	description: string;
	dueDate: string | null;
	destination: 'todoist' | 'linear' | 'notion' | null;
}

export const TASK_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	properties: {
		title: { type: 'string' },
		description: { type: 'string' },
		dueDate: { type: ['string', 'null'] },
		destination: { type: ['string', 'null'], enum: ['todoist', 'linear', 'notion', null] }
	},
	required: ['title', 'description', 'dueDate', 'destination']
};

export function parseTaskProposal(content: string): TaskProposal | null {
	const stripped = content.replace(/```(?:json)?/g, '').trim();
	const start = stripped.indexOf('{');
	const end = stripped.lastIndexOf('}');
	if (start === -1 || end <= start) return null;
	try {
		const raw = JSON.parse(stripped.slice(start, end + 1)) as Record<string, unknown>;
		return taskProposal(raw);
	} catch {
		return null;
	}
}

export function taskProposal(raw: Record<string, unknown>): TaskProposal | null {
	const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 200) : '';
	const description =
		typeof raw.description === 'string' ? raw.description.trim().slice(0, 2000) : '';
	const due = typeof raw.dueDate === 'string' ? raw.dueDate.trim() : null;
	const dueDate = due && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(due)
		? due
		: null;
	const destination =
		raw.destination === 'todoist' || raw.destination === 'linear' || raw.destination === 'notion'
			? raw.destination
			: null;
	return title ? { title, description, dueDate, destination } : null;
}
