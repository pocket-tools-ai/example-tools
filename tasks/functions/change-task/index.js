// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// items are as itemsFrom has it in ui/app.js.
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

function itemsFrom(ctx) {
	const topicId = ctx.topic('items');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const byHash = new Map();
	for (const { hash, type, payload } of inOrder(logs)) {
		if (type === 'add-item') byHash.set(hash, { id: hash, title: payload.text.trim(), done: false });
		if (type === 'remove-item') byHash.delete(payload.item);
		const item = byHash.get(payload.item);
		if (type === 'edit-item' && item) Object.assign(item, { title: payload.text.trim(), lastEdit: hash });
		if (type === 'check-item' && item) Object.assign(item, { done: payload.done, lastCheck: hash });
	}
	return { topicId, byHash };
}

const known = ({ id, title, done }) => ({ id, title, done });

// The list keeps no notes or days. Each change names the one it follows, as the page's do.
export function call({ id, title, done }, ctx) {
	const { topicId, byHash } = itemsFrom(ctx);
	const item = byHash.get(id);
	if (!item) return { changed: false };
	if (title !== undefined) ctx.createOperation(topicId, 'edit-item', { item: id, text: title.trim(), ...(item.lastEdit && { after: item.lastEdit }) });
	if (done !== undefined) ctx.createOperation(topicId, 'check-item', { item: id, done, ...(item.lastCheck && { after: item.lastCheck }) });
	return { changed: true };
}
