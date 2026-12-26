// A function cannot import: `inOrder` is as in ui/lib/logs.js, and whose each
// slot is, as bookingsFrom has it in ui/bookings.js.
function inOrder(logs) {
	const known = new Set(logs.flatMap(log => log.ops.map(op => op.hash)));
	const timeOf = new Map();
	const waiting = logs.map(({ ops }) => ({ ops, next: 0, last: -Infinity }));
	for (let moved = true; moved; ) {
		moved = false;
		for (const log of waiting) {
			while (log.next < log.ops.length) {
				const op = log.ops[log.next];
				const named = Object.values(op.payload).filter(value => known.has(value));
				if (named.some(hash => !timeOf.has(hash))) break;
				log.last = Math.max(op.timestamp, log.last + 1, ...named.map(hash => timeOf.get(hash) + 1));
				timeOf.set(op.hash, log.last);
				log.next++;
				moved = true;
			}
		}
	}
	return logs
		.flatMap(log => log.ops)
		.filter(op => timeOf.has(op.hash))
		.sort((a, b) => timeOf.get(a.hash) - timeOf.get(b.hash) || (a.hash < b.hash ? -1 : 1));
}

function minutesOf(time) {
	const [hours, minutes] = time.split(':').map(Number);
	return hours * 60 + minutes;
}

const timeOf = minutes => [Math.floor(minutes / 60), minutes % 60].map(part => String(part).padStart(2, '0')).join(':');

// An event ends on the day it starts, and there is no 24:00.
const endOf = ({ slotMinutes }, start) => timeOf(Math.min(minutesOf(start) + slotMinutes, 24 * 60 - 1));

// Only what the person has booked: what the others have is nothing of theirs to
// attend to.
export function call({ from, to }, ctx) {
	const topicId = ctx.topic('bookings');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const things = new Map();
	const booked = new Map();
	const queues = new Map();
	const queueOf = ({ thing, day, start }) => {
		const key = [thing, day, start].join();
		return queues.get(key) ?? queues.set(key, new Map()).get(key);
	};
	for (const { hash, author, type, payload } of inOrder(logs)) {
		if (type === 'add-thing') things.set(hash, payload);
		if (type === 'remove-thing') things.delete(payload.thing);
		if (type === 'book-slot') {
			booked.set(hash, payload);
			const queue = queueOf(payload);
			if (![...queue.values()].includes(author)) queue.set(hash, author);
		}
		if (type === 'cancel-booking') queueOf(booked.get(payload.booking)).delete(payload.booking);
	}
	const events = [];
	for (const queue of queues.values()) {
		const [first] = queue;
		if (!first || first[1] !== ctx.me()) continue;
		const { thing: thingHash, day, start } = booked.get(first[0]);
		const thing = things.get(thingHash);
		if (thing && day >= from && day <= to) events.push({ title: thing.name.trim(), day, start, end: endOf(thing, start) });
	}
	return { events };
}
