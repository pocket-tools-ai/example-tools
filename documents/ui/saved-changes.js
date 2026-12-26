// Reads what was saved of a document, from its last snapshot on.
import { allLogsForTopic, blobUrl, getLog, onNewOperations } from './__api.js';
import { fromBase64 } from './base64.js';
import { decodeImportBlobMeta } from './lib/loro/index.js';

// More than there are in a log between two snapshots, sum-ups among them.
const PAGE = 200;

const updatesOf = ops => ops.filter(({ type }) => type === 'change').map(({ payload }) => fromBase64(payload.update));

function isAlreadyIn(doc, update) {
	try {
		const ends = decodeImportBlobMeta(update, false).partialEndVersionVector.toJSON();
		return ends.size > 0 && [...ends].every(([peer, end]) => (doc.version().get(peer) ?? 0) >= end);
	} catch {
		// It is not Loro's.
		return false;
	}
}

async function mergeSnapshot(doc, hash) {
	try {
		const response = await fetch(blobUrl(hash));
		doc.import(new Uint8Array(await response.arrayBuffer()));
	} catch (error) {
		// It may not have reached this device: then every change is read.
		console.warn(error);
	}
}

/**
 * Puts the snapshots there are in `doc`, and calls `onChanges({ updates, hasSnapshot })` with
 * what they do not have and then with each thing that is saved. Resolves, once all there was is
 * read, with how to stop.
 */
export async function followSavedChanges(topicId, doc, onChanges) {
	const readUpTo = new Map();

	// Each log is read from its end back to what a snapshot has: what comes
	// before that in the log is in the snapshot too.
	async function readAll() {
		const logs = await Promise.all(
			(await allLogsForTopic(topicId)).map(async ({ logId, length }) => {
				readUpTo.set(logId, length);
				const from = Math.max(0, length - PAGE);
				return { logId, from, ops: await getLog(topicId, logId, from, length) };
			}),
		);
		for (const { ops } of logs) {
			const summedUp = ops.findLast(({ blobs }) => blobs.length > 0);
			if (summedUp) await mergeSnapshot(doc, summedUp.blobs[0]);
		}
		for (let { logId, from, ops } of logs) {
			for (;;) {
				const all = updatesOf(ops);
				const updates = all.filter(update => !isAlreadyIn(doc, update));
				onChanges({ updates, hasSnapshot: false });
				if (from === 0 || updates.length < all.length) break;
				const end = from;
				from = Math.max(0, end - PAGE);
				ops = await getLog(topicId, logId, from, end);
			}
		}
	}

	async function readNew({ logId, length }) {
		const from = readUpTo.get(logId) ?? 0;
		if (length <= from) return;
		const ops = await getLog(topicId, logId, from, length);
		readUpTo.set(logId, length);
		onChanges({ updates: updatesOf(ops), hasSnapshot: ops.some(({ blobs }) => blobs.length > 0) });
	}

	// One at a time, and heard from before the first, so that nothing in between is missed.
	const readingAll = readAll();
	let reading = readingAll;
	const readNext = grown => {
		const isRead = reading.then(() => readNew(grown));
		// What one could not read, the next one reads.
		reading = isRead.catch(() => {});
	};
	const stop = onNewOperations(grown => {
		if (grown.topicId === topicId) readNext(grown);
	});
	await readingAll;
	return stop;
}
