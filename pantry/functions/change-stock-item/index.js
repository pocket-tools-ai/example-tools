// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// items are as itemsFrom has it in ui/items.js.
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

const rounded = quantity => Math.round(quantity * 1000) / 1000;

function itemsFrom(ctx) {
	const topicId = ctx.topic('items');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const byHash = new Map();
	for (const { hash, type, payload } of inOrder(logs)) {
		if (type === 'add-item') byHash.set(hash, { ...payload, name: payload.name.trim(), quantity: rounded(payload.quantity) });
		if (type === 'remove-item') byHash.delete(payload.item);
		const item = byHash.get(payload.item);
		if (!item) continue;
		item.lastChange = hash;
		if (type === 'edit-item') {
			const { name = item.name, unit = item.unit, expires = item.expires } = payload;
			Object.assign(item, { name: name.trim(), unit, expires });
		}
		if (type === 'change-quantity') {
			item.quantity = Math.max(0, rounded(item.quantity + payload.by));
			if (item.quantity === 0) item.expires = null;
		}
	}
	return { topicId, byHash };
}

const known = (id, { name, quantity, unit, expires }) => ({ id, name, quantity, ...(unit !== 'unitats' && { unit }), ...(expires && { expires }) });

// As the page: the quantity by how much it changes, never the total, and each
// change after the last one of the same thing.
export function call({ id, by, ...fields }, ctx) {
	const { topicId, byHash } = itemsFrom(ctx);
	const item = byHash.get(id);
	if (!item) return { changed: false };
	const after = item.lastChange && { after: item.lastChange };
	if (by) ctx.createOperation(topicId, 'change-quantity', { item: id, by, ...after });
	const edit = { ...fields, ...(fields.name !== undefined && { name: fields.name.trim() }) };
	if (Object.keys(edit).length > 0) ctx.createOperation(topicId, 'edit-item', { item: id, ...edit, ...after });
	return { changed: true };
}
