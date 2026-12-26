// Who can be added to an album, and the albums one is added to: in public, so
// that anyone who has the tool can add anyone.
import { createOperation, me, myKeyBundle, topic, topicLogs } from './__api.js';
import { inOrder, topicStores } from './lib/logs.js';
import { offerToIntroduceMyself, refreshMyProfile } from './lib/profiles.js';
import { write } from './lib/screens.js';

const myId = await me();
const peopleTopic = await topic('people');

function latestBundles(ops) {
	const byAuthor = new Map();
	for (const { author, type, payload } of ops) if (type === 'introduce') byAuthor.set(author, payload.bundle);
	return byAuthor;
}

/** `const { bundles } = await bundlesOf(context)`: a `Map` from the id of each person to what `addMember` takes to add them. */
export const bundlesOf = topicStores('people', { bundles: latestBundles });

export const invite = (album, member) => createOperation(peopleTopic, 'invite', { album, member });

/** Calls `onInvited` with the topic of each album this person was invited to, now and from now on. */
export function followInvites(onInvited) {
	const known = new Set();
	topicLogs(peopleTopic, logs => {
		for (const { type, payload } of inOrder(logs)) {
			if (type !== 'invite' || payload.member !== myId || known.has(payload.album)) continue;
			known.add(payload.album);
			onInvited(payload.album);
		}
	});
}

const publishedBundle = () =>
	new Promise(resolve => {
		const stop = topicLogs(peopleTopic, logs => {
			resolve(latestBundles(inOrder(logs)).get(myId));
			setTimeout(() => stop());
		});
	});

/** Call it each time the tool opens: a bundle changes with time. Only who has said who they are is offered to others. */
export async function letOthersAddMe() {
	await refreshMyProfile();
	if (!(await offerToIntroduceMyself())) return;
	const bundle = await myKeyBundle();
	if (bundle !== (await publishedBundle())) await write(peopleTopic, 'introduce', { bundle });
}
