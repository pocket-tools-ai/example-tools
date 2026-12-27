// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// events are as eventsFrom has it in ui/app.js.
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

function eventsFrom(ctx) {
	const topicId = ctx.topic('events');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const byHash = new Map();
	for (const { hash, type, payload } of inOrder(logs)) {
		const { event, ...changes } = payload;
		if (type === 'add-event') byHash.set(hash, payload);
		if (type === 'edit-event' && byHash.has(event)) byHash.set(event, { ...byHash.get(event), ...changes });
		if (type === 'remove-event') byHash.delete(event);
	}
	return { topicId, byHash };
}

const known = (id, { title, day, start, end }) => ({ id, title, day, ...(start && { start }), ...(start && end >= start && { end }) });

// As the page's form: only what changes, and `null` for a time taken away.
export function call({ id, ...changes }, ctx) {
	const { topicId, byHash } = eventsFrom(ctx);
	if (!byHash.has(id)) return { changed: false };
	const edit = { ...changes, ...(changes.title !== undefined && { title: changes.title.trim() }) };
	if (Object.keys(edit).length > 0) ctx.createOperation(topicId, 'edit-event', { event: id, ...edit });
	return { changed: true };
}
