import { createOperation, me, topic, topicLogs } from './__api.js';
import { newSalt, promiseOf, resultOfShot } from './fleet.js';
import { inOrder } from './lib/logs.js';
import { write } from './lib/screens.js';
import { keyOfPair, matchesOfPair } from './matches.js';
import { keepMyFleet, myFleet, onMyFleets } from './my-fleets.js';

const myId = await me();

// Followed for as long as the tool is open, whatever the screen: a shot is
// answered as soon as this device sees it.
const playedWith = new Map();
const following = new Map();

const redraws = new Set();
const redrawAll = () => redraws.forEach(redraw => redraw());

/** For a component that shows matches. */
export function redrawWithMatches({ $update, $onMounted, $onBeforeUnmount }) {
	$onMounted(() => redraws.add($update));
	$onBeforeUnmount(() => redraws.delete($update));
}

const matchesWith = other => matchesOfPair(playedWith.get(other)?.ops ?? [], [myId, other]);

/** What this person and another have played: `now` is the last match, going on or over. */
export function historyWith(other) {
	const matches = matchesWith(other);
	const wonBy = person => matches.filter(({ isOver, winner }) => isOver && winner === person).length;
	return { now: matches.at(-1) ?? null, previous: matches.at(-2) ?? null, mine: wonBy(myId), theirs: wonBy(other) };
}

export function followMatchesWith(other) {
	if (!following.has(other)) {
		const isFollowed = follow(other);
		following.set(other, isFollowed);
		isFollowed.catch(() => following.delete(other));
	}
	return following.get(other);
}

async function follow(other) {
	const topicId = await topic('pair', keyOfPair(myId, other));
	await new Promise(whenRead => {
		topicLogs(topicId, logs => {
			const ops = inOrder(logs);
			playedWith.set(other, { topicId, ops });
			redrawAll();
			whenRead();
			writeWhatIsOwedTo(other);
		});
	});
}

// ---- What this device writes by itself ----

function owedIn({ start, lostStart, isJoined, isOver, last, next, shots, fleetOf, reveals }) {
	const after = last.hash;
	// Both had started at once, so this person's ships are already placed.
	if (!isJoined && start.author !== myId && lostStart) return { type: 'join', payload: { after, fleet: lostStart.payload.fleet } };
	const fleet = myFleet(fleetOf.get(myId));
	if (!fleet) return null;
	if (isOver) return reveals.has(myId) ? null : { type: 'reveal', payload: { after, ...fleet } };
	if (last.type !== 'shoot' || next !== myId) return null;
	const cells = shots.filter(({ author }) => author !== myId).map(({ cell }) => cell);
	return { type: 'answer', payload: { after, result: resultOfShot(fleet.ships, cells.slice(0, -1), cells.at(-1)) } };
}

const alreadyWritten = new Set();
const TRY_AGAIN_MS = 3000;

function writeWhatIsOwedTo(other) {
	const { topicId } = playedWith.get(other);
	for (const { type, payload } of matchesWith(other).map(owedIn).filter(Boolean)) {
		const what = `${type} ${payload.after}`;
		if (alreadyWritten.has(what)) continue;
		alreadyWritten.add(what);
		// Nobody asked for it, so nobody is told that it failed: the match says that
		// it waits, and it is tried again.
		createOperation(topicId, type, payload).catch(error => {
			console.warn(error);
			alreadyWritten.delete(what);
			setTimeout(() => writeWhatIsOwedTo(other), TRY_AGAIN_MS);
		});
	}
}

onMyFleets(() => {
	[...playedWith.keys()].forEach(writeWhatIsOwedTo);
	redrawAll();
});

// ---- What the person does ----

export const isGoingOn = match => match !== null && !match.isOver;
export const isMyTurn = match => isGoingOn(match) && match.next === myId;
/** Someone started it, and this person has not placed their ships. */
export const isRequest = match => isMyTurn(match) && !match.isJoined;
export const canShoot = match => isMyTurn(match) && match.isJoined && match.last.type !== 'shoot';

/** Joins the match that the other started, or starts one. Resolves with whether it was written. */
export async function playWith(other, ships) {
	const secret = { ships, salt: newSalt() };
	const fleet = promiseOf(secret);
	// Kept first: a promise whose ships are lost could never be answered for.
	if (!(await keepMyFleet({ fleet, ...secret }))) return false;
	const { topicId } = playedWith.get(other);
	const { now } = historyWith(other);
	if (isRequest(now)) return write(topicId, 'join', { after: now.last.hash, fleet });
	if (isGoingOn(now)) return true;
	return write(topicId, 'start', now ? { fleet, after: now.last.hash } : { fleet });
}

export const shootAt = (other, cell) => write(playedWith.get(other).topicId, 'shoot', { after: historyWith(other).now.last.hash, cell });
