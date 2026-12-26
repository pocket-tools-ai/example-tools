import { addMember, createOperation, createSpace, joinSpace, listTopics, me, removeMember, topicLogs, topicMembers } from './__api.js';
import { inOrder } from './lib/logs.js';
import { sayItWasNotSaved, write } from './lib/screens.js';
import { invite } from './people.js';

const myId = await me();

// ---- What is in one ----

function albumFrom(ops) {
	const photos = new Map();
	const memberships = new Map();
	const album = { name: '', memberships };
	for (const { hash, author, type, payload, blobs } of ops) {
		if (type === 'name-album') Object.assign(album, { name: payload.name.trim(), lastNaming: hash });
		if (type === 'add-photo') photos.set(hash, { hash, author, taken: payload.taken, photo: blobs[0], thumbnail: blobs[1] });
		if (type === 'remove-photo') photos.delete(payload.photo);
		if (type === 'tell-membership') memberships.set(payload.member, { hash, isIn: payload.isIn });
	}
	const newestFirst = [...photos.values()].reverse().sort((a, b) => (a.taken < b.taken) - (a.taken > b.taken));
	return { ...album, photos: newestFirst, lastChange: ops.at(-1)?.timestamp };
}

// ---- All of them ----

const albums = new Map();
const redraws = new Set();
export const redrawAlbums = () => redraws.forEach(redraw => redraw());

/** For a component that shows albums. */
export function redrawWithAlbums({ $update, $onMounted, $onBeforeUnmount }) {
	$onMounted(() => {
		redraws.add($update);
		// Something may have come while it was being drawn.
		$update();
	});
	$onBeforeUnmount(() => redraws.delete($update));
}

// While the tool is open and never closed: the first page shows all of them.
const follow = topicId =>
	new Promise(resolve => {
		albums.set(topicId, { topicId, members: [], ...albumFrom([]) });
		const change = more => {
			Object.assign(albums.get(topicId), more);
			redrawAlbums();
		};
		topicMembers(topicId, members => change({ members: members.map(({ member }) => member) }));
		topicLogs(topicId, logs => {
			change(albumFrom(inOrder(logs)));
			resolve();
		});
	});

/** Nothing says that this device is in another album: whoever starts or joins one calls this. */
export async function findAlbums() {
	const topics = await listTopics();
	const isNew = ({ kind, id, topicType }) => kind === 'space' && topicType === 'albums' && !albums.has(id);
	await Promise.all(topics.filter(isNew).map(({ id }) => follow(id)));
}

// Opening the tool, the app takes a moment to say who is in: nobody yet does not
// mean out. And until its name arrives there is nothing to show: anyone can
// invite to an album that does not exist.
function isShown({ name, members, memberships }) {
	if (!name) return false;
	return members.length > 0 ? members.includes(myId) : memberships.get(myId)?.isIn !== false;
}

export const shownAlbums = () => [...albums.values()].filter(isShown).sort((a, b) => b.lastChange - a.lastChange);

/** Nothing if the person is not in it. */
export const albumOf = topicId => shownAlbums().find(album => album.topicId === topicId);

export async function joinAlbum(topicId) {
	try {
		await joinSpace('albums', topicId);
		await findAlbums();
	} catch (error) {
		// Anyone can write an invite to nowhere, and nobody here asked for it.
		console.warn(error);
	}
}

// ---- Who is in ----

/** Gives back who could not be added: what others need to add someone runs out if they do not open the tool for long. */
export async function addPeople(album, chosen, bundles) {
	const { topicId } = album;
	const membersBefore = album.members;
	const left = [];
	for (const member of chosen) {
		// Someone else may have added them meanwhile.
		if (album.members.includes(member)) continue;
		try {
			// Adding them comes last: if any of it fails, all of it can be tried again.
			await invite(topicId, member);
			const last = album.memberships.get(member);
			if (last?.isIn === false) await createOperation(topicId, 'tell-membership', { member, isIn: true, after: last.hash });
			// Everyone may add people, so an album never depends on who started it.
			const added = await addMember(topicId, bundles.get(member), 'manage');
			// Anyone can publish anyone's bundle as theirs.
			if (added !== member) {
				if (!membersBefore.includes(added)) await removeMember(topicId, added);
				throw new Error('the bundle is someone else’s');
			}
		} catch (error) {
			console.warn(error);
			left.push(member);
		}
	}
	return left;
}

/** Resolves with its topic and who could not be added, or nothing if it could not be started, which it says. */
export async function startAlbum(name, chosen, bundles) {
	try {
		const topicId = await createSpace('albums');
		await createOperation(topicId, 'name-album', { name });
		await findAlbums();
		return { topicId, left: await addPeople(albums.get(topicId), chosen, bundles) };
	} catch (error) {
		sayItWasNotSaved(error);
		return null;
	}
}

/** Resolves with whether they are out. It is told before, since nothing can be written after. */
export async function leaveAlbum({ topicId, memberships }) {
	const last = memberships.get(myId);
	let told;
	try {
		told = await createOperation(topicId, 'tell-membership', { member: myId, isIn: false, ...(last && { after: last.hash }) });
		await removeMember(topicId, myId);
		return true;
	} catch (error) {
		sayItWasNotSaved(error);
		if (told) await write(topicId, 'tell-membership', { member: myId, isIn: true, after: told });
		return false;
	}
}
