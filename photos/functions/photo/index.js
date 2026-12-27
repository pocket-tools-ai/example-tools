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

function albumFrom(id, ctx) {
	const logs = ctx.allLogsForTopic(id).map(({ logId, length }) => ({ ops: ctx.getLog(id, logId, 0, length) }));
	const photos = new Map();
	const album = { id, name: '', isIn: true };
	for (const { hash, author, type, payload, blobs } of inOrder(logs)) {
		if (type === 'name-album') Object.assign(album, { name: payload.name.trim(), lastNaming: hash });
		if (type === 'add-photo') photos.set(hash, { id: hash, author, taken: payload.taken, photo: blobs[0], thumbnail: blobs[1] });
		if (type === 'remove-photo') photos.delete(payload.photo);
		if (type === 'tell-membership' && payload.member === ctx.me()) album.isIn = payload.isIn;
	}
	const newestFirst = [...photos.values()].reverse().sort((a, b) => (a.taken < b.taken) - (a.taken > b.taken));
	return { ...album, photos: newestFirst };
}

// The device keeps what was in an album that the person has left, and one not named yet is still being made.
const myAlbums = ctx =>
	ctx
		.listTopics()
		.filter(({ kind, topicType }) => kind === 'space' && topicType === 'albums')
		.map(({ id }) => albumFrom(id, ctx))
		.filter(({ isIn, name }) => isIn && name);

function imageOf(hash, ctx) {
	try {
		return ctx.readBlob(hash);
	} catch {
		// It has not reached this device yet.
		return null;
	}
}

const dayOf = ({ taken }) => taken.slice(0, 10);

export function call({ id }, ctx) {
	for (const album of myAlbums(ctx)) {
		const photo = album.photos.find(photo => photo.id === id);
		if (!photo) continue;
		const image = imageOf(photo.photo, ctx);
		return { photo: { id, day: dayOf(photo), album: album.name, ...(image && { image }) } };
	}
	return {};
}
