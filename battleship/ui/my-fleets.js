import { createSpace, listTopics, topicLogs } from './__api.js';
import { sayItWasNotSaved, write } from './lib/screens.js';

// Where this person's ships are, by what they promised of them. It is in a
// private topic that nobody else is added to, so that it is still here when the
// tool opens again. Usually one topic: two devices that each started theirs make two.
const fleets = new Map();
const followed = new Set();
const listeners = new Set();

export const myFleet = promise => fleets.get(promise);
export const onMyFleets = listener => listeners.add(listener);

function follow(topicId) {
	if (followed.has(topicId)) return;
	followed.add(topicId);
	return new Promise(whenRead => {
		topicLogs(topicId, logs => {
			for (const { payload } of logs.flatMap(({ ops }) => ops)) fleets.set(payload.fleet, { ships: payload.ships, salt: payload.salt });
			listeners.forEach(tell => tell());
			whenRead();
		});
	});
}

export async function followMyFleets() {
	const mine = (await listTopics()).filter(({ kind, topicType }) => kind === 'space' && topicType === 'fleets');
	await Promise.all(mine.map(({ id }) => follow(id)));
}

/** Resolves with whether it was written. */
export async function keepMyFleet(fleet) {
	try {
		await followMyFleets();
		if (followed.size === 0) follow(await createSpace('fleets'));
	} catch (error) {
		sayItWasNotSaved(error);
		return false;
	}
	return write([...followed].sort()[0], 'keep-fleet', fleet);
}
