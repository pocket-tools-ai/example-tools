import { callAll } from './__api.js';
import { minutesOf } from './slots.js';

// What lasts all day is left out: a birthday, or milk that expires, does not
// keep anyone from doing the washing.
function isDuring({ start, end }, { startsAt, endsAt }) {
	if (!start) return false;
	const eventStart = minutesOf(start);
	const eventEnd = end ? minutesOf(end) : eventStart;
	return eventStart < endsAt && (eventEnd > startsAt || eventStart >= startsAt);
}

/** What the person has during a slot in their other tools, each with the tool it came from in `from`. */
export async function myEventsDuring(day, slot) {
	try {
		const results = await callAll('events', { from: day, to: day });
		return results
			.flatMap(({ tool, output }) => (output?.events ?? []).map(event => ({ ...event, from: tool.name })))
			.filter(event => event.day === day && isDuring(event, slot));
	} catch (error) {
		// It is only a warning: without it, booking goes on.
		console.warn(error);
		return [];
	}
}
