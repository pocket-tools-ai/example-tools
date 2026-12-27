// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// boards are as boardsFrom has it in ui/boards.js.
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

function boardsFrom(ctx) {
	const topicId = ctx.topic('boards');
	const ops = inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) })));
	const undone = new Set(ops.filter(({ type }) => type === 'undo').map(({ payload }) => payload.action));
	const standing = ops.filter(({ hash }) => !undone.has(hash));
	const erased = new Set(standing.filter(({ type }) => type === 'erase-strokes').flatMap(({ payload }) => payload.strokes));
	const byHash = new Map();
	for (const { hash, type, payload } of standing) {
		if (type === 'add-board') byHash.set(hash, { id: hash, name: '', strokes: [] });
		if (type === 'remove-board') byHash.delete(payload.board);
		const board = byHash.get(payload.board);
		if (!board || erased.has(hash)) continue;
		if (type === 'rename-board') Object.assign(board, { name: payload.name.trim(), lastRename: hash });
		if (type === 'add-stroke') board.strokes.push(payload);
	}
	return { topicId, byHash };
}

const known = ({ id, name, strokes }) => ({ id, name, strokes: strokes.length });

// As askForName in ui/boards.js: naming the one it follows keeps it after that.
export function call({ id, name }, ctx) {
	const { topicId, byHash } = boardsFrom(ctx);
	const board = byHash.get(id);
	if (!board) return { changed: false };
	if (name.trim() !== board.name) ctx.createOperation(topicId, 'rename-board', { board: id, name: name.trim(), ...(board.lastRename && { after: board.lastRename }) });
	return { changed: true };
}
