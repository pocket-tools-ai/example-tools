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

const plainText = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function call({ name = '', run_out = false }, ctx) {
	const wanted = plainText(name);
	const items = [...itemsFrom(ctx).byHash].filter(([, item]) => item.quantity === 0 === run_out && plainText(item.name).includes(wanted));
	return { items: items.map(([id, item]) => known(id, item)) };
}
