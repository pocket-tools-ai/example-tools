// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// documents are as documentsFrom has it in ui/documents.js.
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

function documentsFrom(ctx) {
	const topicId = ctx.topic('documents');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const byHash = new Map();
	for (const { hash, type, payload } of inOrder(logs)) {
		if (type === 'add-document') byHash.set(hash, { id: hash, title: '' });
		if (type === 'rename-document' && byHash.has(payload.document)) byHash.get(payload.document).title = payload.title.trim();
		if (type === 'remove-document') byHash.delete(payload.document);
	}
	return [...byHash.values()];
}

// Nor can it load Loro, which merges what each one wrote: whoever asks does.
function updatesOf(document, ctx) {
	const topicId = ctx.topic('document', document);
	const ops = ctx.allLogsForTopic(topicId).flatMap(({ logId, length }) => ctx.getLog(topicId, logId, 0, length));
	return ops.filter(({ type }) => type === 'change').map(({ payload }) => payload.update);
}

// They weigh, with all that was ever written: one is enough for an answer.
export function call({ from = 0 }, ctx) {
	const all = documentsFrom(ctx);
	const documents = all.slice(from, from + 1).map(({ id, title }) => ({ title, updates: updatesOf(id, ctx) }));
	return { documents, ...(from + 1 < all.length && { next: from + 1 }) };
}
