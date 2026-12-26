import { areWellPlaced, promiseOf, resultOfShot, SHIP_LENGTHS } from './fleet.js';

/** The key of the topic of what two people play with each other, whoever of the two asks. */
export const keyOfPair = (one, other) => [one, other].sort().join('-');

/** Whose ships were not where they had promised, or who did not say the truth about a shot. */
function cheatersIn({ fleetOf, shots, reveals }) {
	const isTrue = (author, { payload }) => {
		if (promiseOf(payload) !== fleetOf.get(author) || !areWellPlaced(payload.ships)) return false;
		const received = shots.filter(shot => shot.author !== author);
		const cells = received.map(({ cell }) => cell);
		return received.every(({ cell, result }, at) => result === resultOfShot(payload.ships, cells.slice(0, at), cell));
	};
	return [...reveals].filter(([author, reveal]) => !isTrue(author, reveal)).map(([author]) => author);
}

/**
 * What two people have played with each other, oldest first, from the
 * operations of their topic. Anyone can write in the topic, and what others write
 * is left out. Each names the one before it in `after`, and a `start` the last
 * answer of the match before. Of two that follow the same one, the first counts,
 * and an author's log keeps its order, so nobody takes one back. If both start at
 * once, it is the match that went on.
 */
export function matchesOfPair(ops, pair) {
	const following = new Map();
	for (const op of ops.filter(({ author }) => pair.includes(author))) {
		const key = `${op.type} ${op.payload.after ?? ''}`;
		following.set(key, [...(following.get(key) ?? []), op]);
	}
	const allAfter = (type, hash = '') => following.get(`${type} ${hash}`) ?? [];
	const firstAfter = (type, hash) => allAfter(type, hash)[0];
	const otherThan = player => pair.find(person => person !== player);

	const matches = [];
	let previousEnd;
	for (;;) {
		const starts = allAfter('start', previousEnd);
		const start = starts.find(({ hash }) => firstAfter('join', hash)) ?? starts[0];
		if (!start) return matches;
		const join = firstAfter('join', start.hash);
		const shots = [];
		let last = join ?? start;
		for (let shot = join && firstAfter('shoot', join.hash); shot; shot = firstAfter('shoot', last.hash)) {
			const answer = firstAfter('answer', shot.hash);
			shots.push({ hash: shot.hash, author: shot.author, cell: shot.payload.cell, result: answer?.payload.result });
			last = answer ?? shot;
			if (!answer) break;
		}

		const sunkBy = player => shots.filter(({ author, result }) => author === player && result === 'sunk').length;
		const sinker = pair.find(player => sunkBy(player) === SHIP_LENGTHS.length) ?? null;
		const reveals = new Map(sinker ? allAfter('reveal', last.hash).toReversed().map(op => [op.author, op]) : []);
		const match = {
			start,
			// Whoever of the two did not start, and had started another at once.
			lostStart: starts.find(({ author }) => author !== start.author),
			isJoined: Boolean(join),
			fleetOf: new Map([start, join].filter(Boolean).map(op => [op.author, op.payload.fleet])),
			shots,
			last,
			isOver: sinker !== null,
			// Whoever has to do something for it to go on.
			next: ['start', 'shoot'].includes(last.type) ? otherThan(last.author) : last.author,
			reveals,
		};
		const cheaters = cheatersIn(match);
		const honest = pair.filter(player => !cheaters.includes(player));
		const fairWinner = honest.length === 2 ? sinker : (honest[0] ?? null);
		matches.push({
			...match,
			cheaters,
			isChecked: pair.every(player => reveals.has(player)),
			// Not before they show their ships: a cheat would never do it.
			winner: reveals.has(sinker) ? fairWinner : null,
		});
		if (!sinker) return matches;
		previousEnd = last.hash;
	}
}
