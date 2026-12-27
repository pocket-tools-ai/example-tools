// A function cannot import: `inOrder` is as in ui/lib/logs.js, `matchesOfPair` as in
// ui/matches.js, and how a match stands as standingOf has it in ui/app.js.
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

// The latest name each person gave, as ui/lib/profiles.js has it.
function namesFrom(ctx) {
	const names = new Map();
	for (const { author, payload } of opsOf(ctx, ctx.topic('profiles'))) names.set(author, payload.name.trim());
	return names;
}

const keyOfPair = (one, other) => [one, other].sort().join('-');

function matchesOfPair(ops, pair, stepType, isOver) {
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

// Of everyone who has said who they are, as the first page follows them.
function gamesOf(ctx, stepType, isOver, gameOf, over) {
	const me = ctx.me();
	const names = namesFrom(ctx);
	const games = [...names.keys()]
		.filter(person => person !== me)
		.flatMap(other => {
			const ops = opsOf(ctx, ctx.topic('pair', keyOfPair(me, other)));
			return matchesOfPair(ops, [me, other], stepType, isOver).map(match => {
				const last = match.steps.at(-1) ?? match.start;
				return { at: last.timestamp, game: { id: match.start.hash, with: names.get(other), ...gameOf(match, me) } };
			});
		});
	return games
		.sort((one, other) => other.at - one.at)
		.map(({ game }) => game)
		.filter(game => over === undefined || game.over === over);
}

const LINES = [
	[0, 1, 2], [3, 4, 5], [6, 7, 8],
	[0, 3, 6], [1, 4, 7], [2, 5, 8],
	[0, 4, 8], [2, 4, 6],
];

const lineOf = board => LINES.find(([a, b, c]) => board[a] !== null && board[a] === board[b] && board[a] === board[c]) ?? null;

function boardAfter(moves) {
	const board = Array(9).fill(null);
	moves.forEach((move, at) => (board[move.payload.cell] = at % 2));
	return board;
}

const isOver = moves => moves.length === 9 || lineOf(boardAfter(moves)) !== null;

function gameOf({ starter, opponent, steps }, me) {
	const players = [starter, opponent];
	const board = boardAfter(steps);
	const line = lineOf(board);
	if (!isOver(steps)) return { over: false, my_turn: players[steps.length % 2] === me };
	const winner = line && players[board[line[0]]];
	return { over: true, result: !winner ? 'draw' : winner === me ? 'won' : 'lost' };
}

export function call({ over }, ctx) {
	return { games: gamesOf(ctx, 'move', isOver, gameOf, over) };
}
