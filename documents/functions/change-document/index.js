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

// Nor can it load Loro, which merges what each one wrote: the text is that of the
// `sum-up` made with the most edits in it, read from the end of each log.
const PAGE = 50;
function latestSumUp(topicId, { logId, length }, ctx) {
	for (let end = length; end > 0; end -= PAGE) {
		const found = ctx.getLog(topicId, logId, Math.max(0, end - PAGE), end).findLast(op => op.type === 'sum-up');
		if (found) return [found.payload];
	}
	return [];
}

function textOf(document, ctx) {
	const topicId = ctx.topic('document', document);
	const sumUps = ctx.allLogsForTopic(topicId).flatMap(log => latestSumUp(topicId, log, ctx));
	return sumUps.reduce((most, one) => (one.edits > most.edits ? one : most), { text: '', edits: 0 }).text;
}

const plainText = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function documentsFrom(ctx) {
	const topicId = ctx.topic('documents');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const ops = inOrder(logs);
	const byHash = new Map();
	for (const { hash, type, payload } of ops) {
		if (type === 'add-document') byHash.set(hash, { id: hash, title: '' });
		if (type === 'rename-document' && byHash.has(payload.document)) byHash.get(payload.document).title = payload.title.trim();
		if (type === 'remove-document') byHash.delete(payload.document);
	}
	// As the page's `afterLatest`: naming the latest puts what is written after it.
	const afterLatest = ops.length > 0 ? { after: ops.at(-1).hash } : {};
	return { topicId, byHash, afterLatest };
}

// Only its title: the text is Loro's, which a function cannot load.
export function call({ id, title }, ctx) {
	const { topicId, byHash, afterLatest } = documentsFrom(ctx);
	if (!byHash.has(id)) return { changed: false };
	if (title !== undefined) ctx.createOperation(topicId, 'rename-document', { document: id, title: title.trim(), ...afterLatest });
	return { changed: true };
}
