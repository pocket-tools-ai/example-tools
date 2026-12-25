import { topicLogs, topic } from '../__api.js';

/**
 * Every operation of the topic, in an order that is the same on every device
 * that has them all: after those before it in its author's log, and after
 * those its payload names by hash. The clock, which each author's phone says
 * and may have wrong, only settles the rest.
 */
export function inOrder(logs) {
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

// One per topic on show, however many components read it.
const openTopics = new Map();

/**
 * What a type of topic works out from its operations, said once:
 * `const commentsOf = topicStores('comments', { count: ops => ops.length })`.
 * A component then opens the topic of a key with what it was given,
 * `const { count, topicId } = await commentsOf(context, item.hash)`, which
 * waits for what the device has of it, and redraws whenever `count.value`
 * changes. Components on the same topic share one subscription, which closes
 * when the last of them goes.
 */
export function topicStores(topicType, derived) {
	const worked = ops => Object.fromEntries(Object.entries(derived).map(([name, from]) => [name, from(ops)]));

	return async function openTopic({ $el, $ref, $onBeforeUnmount }, key = '') {
		let gone = false;
		let letGo = () => {};
		$onBeforeUnmount(() => {
			gone = true;
			letGo();
		});

		const topicId = await topic(topicType, key);
		if (!openTopics.has(topicId)) {
			const opened = { values: worked([]), readers: new Set() };
			opened.read = new Promise(resolve => {
				opened.close = topicLogs(topicId, logs => {
					opened.values = worked(inOrder(logs));
					opened.readers.forEach(show => show());
					resolve();
				});
			});
			openTopics.set(topicId, opened);
		}
		const open = openTopics.get(topicId);

		// A component redraws when one of its refs is given a value, which
		// Framework7 cannot do until it has drawn it once: it may still be
		// opening another topic.
		const refs = {};
		const show = () => {
			if (gone) return;
			if (!$el.value) return void requestAnimationFrame(show);
			Object.keys(refs).forEach(name => (refs[name].value = open.values[name]));
		};
		open.readers.add(show);
		letGo = () => {
			open.readers.delete(show);
			if (open.readers.size > 0 || openTopics.get(topicId) !== open) return;
			open.close();
			openTopics.delete(topicId);
		};
		if (gone) letGo();
		await open.read;
		for (const name of Object.keys(derived)) refs[name] = $ref(open.values[name]);
		return { topicId, ...refs };
	};
}
