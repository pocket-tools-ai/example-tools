// A function cannot import: `inOrder` is as in ui/lib/logs.js, the slots as in
// ui/slots.js, and things and whose each slot is as ui/bookings.js has them.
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

// Closing at 00:00 is at the end of the day, and there is no 24:00 in an end.
const closingMinutes = closes => minutesOf(closes) || 24 * 60;
const endOf = ({ slotMinutes }, start) => timeOf(Math.min(minutesOf(start) + slotMinutes, 24 * 60 - 1));

function slotsOf(thing) {
	const starts = [];
	for (let startsAt = minutesOf(thing.opens); startsAt + thing.slotMinutes <= closingMinutes(thing.closes); startsAt += thing.slotMinutes) starts.push(timeOf(startsAt));
	return starts;
}

const slotKey = (thing, day, start) => [thing, day, start].join();

// Each slot has a queue: whoever booked it first has it, and the next one once they cancel.
function bookingsFrom(ctx) {
	const topicId = ctx.topic('bookings');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const things = new Map();
	const booked = new Map();
	const queues = new Map();
	const queueOf = ({ thing, day, start }) => {
		const key = slotKey(thing, day, start);
		return queues.get(key) ?? queues.set(key, new Map()).get(key);
	};
	for (const { hash, author, type, payload } of inOrder(logs)) {
		if (type === 'add-thing') things.set(hash, { ...payload, name: payload.name.trim(), hash, author });
		if (type === 'remove-thing') things.delete(payload.thing);
		if (type === 'book-slot') {
			booked.set(hash, { ...payload, hash, author });
			const queue = queueOf(payload);
			if (![...queue.values()].includes(author)) queue.set(hash, author);
		}
		if (type === 'cancel-booking') queueOf(booked.get(payload.booking)).delete(payload.booking);
	}
	const holderOf = (thing, day, start) => queues.get(slotKey(thing, day, start))?.values().next().value;
	// Those that have their slot, of a thing that is still there.
	const bookings = [...queues.values()].flatMap(queue => {
		const [first] = queue.keys();
		const booking = first && booked.get(first);
		return booking && things.has(booking.thing) ? [booking] : [];
	});
	const inQueue = hash => booked.has(hash) && queues.get(slotKey(booked.get(hash).thing, booked.get(hash).day, booked.get(hash).start)).has(hash);
	return { topicId, things, bookings, booked, holderOf, inQueue };
}

function namesFrom(ctx) {
	const topicId = ctx.topic('profiles');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const names = new Map();
	for (const { author, payload } of inOrder(logs)) names.set(author, payload.name.trim());
	return person => names.get(person) ?? '';
}

function shownBooking({ hash, thing, day, start, author }, things, nameOf, me) {
	return { id: hash, resource: thing, title: things.get(thing).name, day, start, end: endOf(things.get(thing), start), by: nameOf(author), by_the_person: author === me };
}

export function call({ from, to, resource, mine }, ctx) {
	const { things, bookings } = bookingsFrom(ctx);
	const nameOf = namesFrom(ctx);
	const me = ctx.me();
	const asked = ({ thing, day, author }) => day >= from && day <= to && (resource === undefined || thing === resource) && (mine === undefined || (author === me) === mine);
	return { bookings: bookings.filter(asked).map(booking => shownBooking(booking, things, nameOf, me)) };
}
