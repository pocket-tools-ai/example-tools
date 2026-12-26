// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what is in
// an album as albumFrom has it in ui/albums.js.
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

function photosIn(topicId, ctx) {
	const logs = ctx.allLogsForTopic(topicId).map(({ logId, length }) => ({ ops: ctx.getLog(topicId, logId, 0, length) }));
	const photos = new Map();
	let album;
	let isIn = true;
	for (const { hash, type, payload, blobs } of inOrder(logs)) {
		if (type === 'name-album') album = payload.name.trim();
		if (type === 'add-photo') photos.set(hash, { taken: payload.taken, thumbnail: blobs[1] });
		if (type === 'remove-photo') photos.delete(payload.photo);
		if (type === 'tell-membership' && payload.member === ctx.me()) isIn = payload.isIn;
	}
	// The device keeps what was in an album that the person has left.
	return isIn && album ? [...photos.values()].map(photo => ({ ...photo, album })) : [];
}

function imageOf(hash, ctx) {
	try {
		return ctx.readBlob(hash);
	} catch {
		// It has not reached this device yet: the others are given without it.
		return null;
	}
}

export function call({ from, to, limit }, ctx) {
	const newestFirst = ctx
		.listTopics()
		.filter(({ kind, topicType }) => kind === 'space' && topicType === 'albums')
		.flatMap(({ id }) => photosIn(id, ctx))
		.map(photo => ({ ...photo, day: photo.taken.slice(0, 10) }))
		.filter(({ day }) => day >= from && day <= to)
		.sort((a, b) => (a.taken < b.taken) - (a.taken > b.taken));
	const photos = [];
	for (const { day, album, thumbnail } of newestFirst) {
		if (photos.length === limit) break;
		const image = imageOf(thumbnail, ctx);
		if (image) photos.push({ day, album, image });
	}
	return { photos };
}
