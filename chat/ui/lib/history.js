import { allLogsForTopic, getLog, onNewOperations, translate } from '../__api.js';
import { inOrder } from './logs.js';
import { toast } from './screens.js';

const PAGE = 30;

export function sayItCouldNotBeRead(error) {
	console.warn(error);
	toast(translate('conversation_not_read'));
}

/**
 * The newest operations of a topic too long to hold whole. Calls `onChange`
 * with `{ ops, hasOlder }`, in the order `inOrder` gives, now and after each
 * change; `older()` reads a page more. `close()` stops it.
 *
 * Each author's log is read from its end. Everything read is shown, so what
 * was written with a wrong clock is never missing, and an older page may add
 * between what is already there. What an author says about their own
 * operation comes after it in their log: when the first is read, so is the
 * second.
 */
export function openHistory(topicId, onChange) {
	const logs = new Map();
	let closed = false;
	let working = Promise.resolve();

	const unfinished = () => [...logs.values()].filter(log => log.from > 0);
	// The log that was read least far back.
	const lagging = () => unfinished().reduce((a, b) => (a.ops[0].timestamp >= b.ops[0].timestamp ? a : b));
	const tell = () => {
		if (!closed) onChange({ ops: inOrder([...logs.values()]), hasOlder: unfinished().length > 0 });
	};

	async function readBack(log) {
		const from = Math.max(0, log.from - PAGE);
		log.ops = [...(await getLog(topicId, log.logId, from, log.from)), ...log.ops];
		log.from = from;
	}

	async function grow({ logId, length }) {
		const log = logs.get(logId);
		if (log) {
			const read = log.from + log.ops.length;
			if (length > read) log.ops = [...log.ops, ...(await getLog(topicId, logId, read, length))];
		} else if (length > 0) {
			const found = { logId, from: length, ops: [] };
			await readBack(found);
			logs.set(logId, found);
		}
	}

	// One at a time: two reads of a log at once would each add the same.
	const next = work => {
		const isRead = working.then(work).then(() => true, sayItCouldNotBeRead);
		working = isRead;
		return isRead.then(read => read && tell());
	};

	// Listening before the first read, so nothing written in between is missed.
	const stopListening = onNewOperations(grown => {
		if (grown.topicId === topicId) next(() => grow(grown));
	});
	next(async () => {
		for (const log of await allLogsForTopic(topicId)) await grow(log);
	});

	return {
		older: () => next(async () => { if (unfinished().length > 0) await readBack(lagging()); }),
		close() {
			closed = true;
			stopListening();
		},
	};
}
