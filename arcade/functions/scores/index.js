// A function cannot import: `inOrder` is as in ui/lib/logs.js, and the best of each
// as rankingOf has it in ui/scores.js.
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

const opsOf = (ctx, topicId) => inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) })));

// The latest name each player gave, as ui/lib/profiles.js has it.
function namesFrom(ctx) {
	const names = new Map();
	for (const { author, payload } of opsOf(ctx, ctx.topic('profiles'))) names.set(author, payload.name.trim());
	return names;
}

// Of two alike, whoever had it first.
function rankingOf(ops) {
	const bestOfEach = new Map();
	for (const { hash, author, payload } of ops) {
		if (payload.points <= (bestOfEach.get(author)?.points ?? 0)) continue;
		bestOfEach.delete(author);
		bestOfEach.set(author, { id: hash, player: author, points: payload.points });
	}
	return [...bestOfEach.values()].sort((one, other) => other.points - one.points);
}

export function call(_input, ctx) {
	const names = namesFrom(ctx);
	const me = ctx.me();
	const scores = rankingOf(opsOf(ctx, ctx.topic('scores')).filter(({ type }) => type === 'add-score'));
	return { scores: scores.map(({ id, player, points }) => ({ id, name: names.get(player) ?? '', points, by_the_person: player === me })) };
}
