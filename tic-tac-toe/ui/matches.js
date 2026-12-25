/** The key of the topic of what two people play with each other, whoever of the two asks. */
export const keyOfPair = (one, other) => [one, other].sort().join('-');

/**
 * What two people have played with each other, oldest first, from the
 * operations of their topic: `{ starter, opponent, start, steps }`, `steps` being
 * those of `stepType` (a move, a point) after the `start`. Anyone can write in the
 * topic, and what others write is left out. Each names the one before it in `after`, and a `start` the last step of the match before. Of two that
 * follow the same one, the first counts, and an author's log keeps its order,
 * so nobody takes one back. If both start at once, it is the match that went on.
 */
export function matchesOfPair(ops, pair, stepType, isOver) {
	const startsAfter = new Map();
	const stepAfter = new Map();
	for (const op of ops.filter(({ author }) => pair.includes(author))) {
		const { after } = op.payload;
		if (op.type === 'start') startsAfter.set(after, [...(startsAfter.get(after) ?? []), op]);
		if (op.type === stepType && !stepAfter.has(after)) stepAfter.set(after, op);
	}

	const matches = [];
	let previousEnd;
	for (;;) {
		const starts = startsAfter.get(previousEnd) ?? [];
		const start = starts.find(({ hash }) => stepAfter.has(hash)) ?? starts[0];
		if (!start) return matches;
		const steps = [];
		for (let step = stepAfter.get(start.hash); step; step = stepAfter.get(step.hash)) steps.push(step);
		matches.push({ starter: start.author, opponent: pair.find(person => person !== start.author), start, steps });
		if (!isOver(steps)) return matches;
		previousEnd = steps.at(-1).hash;
	}
}
