import { topic } from './__api.js';
import { topicStores } from './lib/logs.js';
import { slotAt } from './slots.js';

export const bookingsTopic = await topic('bookings');

export const slotKey = (thing, day, start) => [thing, day, start].join();

function thingsFrom(ops) {
	const byHash = new Map();
	for (const { hash, author, type, payload } of ops) {
		if (type === 'add-thing') byHash.set(hash, { ...payload, name: payload.name.trim(), hash, author });
		if (type === 'remove-thing') byHash.delete(payload.thing);
	}
	return [...byHash.values()];
}

// Each slot has a queue: whoever booked it first has it, and the next one has
// it once they cancel. Two people may book it before either sees the other's,
// and with the same operations every device works out the same queue.
function bookingsFrom(ops) {
	const things = new Map(thingsFrom(ops).map(thing => [thing.hash, thing]));
	const queues = new Map();
	const queueOf = ({ thing, day, start }) => {
		const key = slotKey(thing, day, start);
		return queues.get(key) ?? queues.set(key, new Map()).get(key);
	};
	const booked = new Map();
	for (const { hash, author, type, payload } of ops) {
		if (type === 'book-slot') {
			booked.set(hash, payload);
			// Booked twice, by a second tap, it is still one: cancelling frees it.
			const queue = queueOf(payload);
			if (![...queue.values()].includes(author)) queue.set(hash, author);
		}
		if (type === 'cancel-booking') queueOf(booked.get(payload.booking)).delete(payload.booking);
	}
	return [...queues.values()].flatMap(queue => {
		const [holder] = queue.values();
		return [...queue].flatMap(([hash, author], place) => {
			const { thing: thingHash, day, start } = booked.get(hash);
			const thing = things.get(thingHash);
			return thing ? [{ hash, author, holder, isNext: place === 1, thing, day, slot: slotAt(thing, start) }] : [];
		});
	});
}

/**
 * `const { things, bookings } = await bookingsOf(context)`. Each booking says in
 * `holder` who has its slot, which is not its `author` when someone was first,
 * and in `isNext` whether it is theirs as soon as who has it cancels.
 */
export const bookingsOf = topicStores('bookings', { things: thingsFrom, bookings: bookingsFrom });
