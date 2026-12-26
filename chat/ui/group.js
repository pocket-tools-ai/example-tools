import { allLogsForTopic, getLog, onNewOperations } from './__api.js';
import { sayItCouldNotBeRead } from './lib/history.js';
import { inOrder } from './lib/logs.js';

const PAGE = 500;
const isAboutTheGroup = ({ type }) => type !== 'send' && type !== 'delete-message';

function groupFrom(ops) {
	const group = { isGroup: ops.length > 0 };
	for (const { hash, type, payload, blobs } of ops) {
		if (type !== 'start-group' && type !== 'edit-group') continue;
		group.lastEdit = hash;
		if (payload.name) group.name = payload.name.trim();
		if (blobs.length > 0) group.picture = blobs[0];
	}
	return group;
}

// Its name may have been given thousands of messages ago: each log is read
// whole once, a page at a time, and only what is about the group is kept.
function readGroup(topicId) {
	const group = { now: null, readers: new Set() };
	const logs = new Map();
	let reading = Promise.resolve();

	async function grow({ logId, length }) {
		if (!logs.has(logId)) logs.set(logId, { read: 0, ops: [] });
		const log = logs.get(logId);
		while (log.read < length) {
			const page = await getLog(topicId, logId, log.read, Math.min(log.read + PAGE, length));
			if (page.length === 0) return;
			log.ops.push(...page.filter(isAboutTheGroup));
			log.read += page.length;
		}
	}
	const tell = () => {
		group.now = groupFrom(inOrder([...logs.values()]));
		group.readers.forEach(show => show(group.now));
	};
	const next = work => {
		const isRead = reading.then(work).then(() => true, sayItCouldNotBeRead);
		reading = isRead;
		isRead.then(read => read && tell());
	};

	// Listening before the first read, so nothing written in between is missed.
	onNewOperations(grown => {
		if (grown.topicId === topicId) next(() => grow(grown));
	});
	next(async () => {
		for (const log of await allLogsForTopic(topicId)) await grow(log);
	});
	return group;
}

const groups = new Map();

/**
 * Calls `onChange` with `{ isGroup, name, picture, lastEdit }`, now and after
 * each change. Read once while the tool is open, however many screens ask.
 * Returns what stops it.
 */
export function followGroup(topicId, onChange) {
	if (!groups.has(topicId)) groups.set(topicId, readGroup(topicId));
	const group = groups.get(topicId);
	group.readers.add(onChange);
	if (group.now) onChange(group.now);
	return () => group.readers.delete(onChange);
}
