import { addMember, blobUrl, createOperation, createSpace, getMembers, listTopics, me, removeMember, storeBlob, topic, topicMembers, translate } from './__api.js';
import { followGroup } from './group.js';
import { openHistory } from './lib/history.js';
import { topicStores } from './lib/logs.js';
import { avatarOf, nameOf } from './lib/profiles.js';
import { escaped, sayItWasNotSaved, theme, toast, write } from './lib/screens.js';

const myId = await me();
export const peopleTopic = await topic('people');

// ---- People: in public, so that anyone can be added to a conversation ----

export function peopleFrom(ops) {
	const byAuthor = new Map();
	for (const op of ops) {
		if (op.type === 'introduce') byAuthor.set(op.author, op.payload);
	}
	return byAuthor;
}

export const peopleOf = topicStores('people', { people: peopleFrom });

// Adds each of them, and gives back who could not be: what others need to
// add someone runs out if that person does not open the tool for long.
async function addPeople(topicId, members, people, access) {
	const left = [];
	const before = new Set((await getMembers(topicId)).map(({ member }) => member));
	for (const member of members) {
		try {
			// Adding them comes last: if any of it fails, all of it can be tried again.
			await createOperation(peopleTopic, 'invite', { conversation: topicId, member });
			const added = await addMember(topicId, people.get(member).bundle, access);
			// Anyone can publish anyone's bundle as theirs.
			if (added !== member) {
				if (!before.has(added)) await removeMember(topicId, added);
				throw new Error('the bundle is someone else’s');
			}
		} catch (error) {
			console.warn(error);
			left.push(member);
		}
	}
	return left;
}

const sayWhoWasLeft = (profiles, left) =>
	toast(translate('people_not_added', { count: left.length, names: escaped(left.map(member => nameOf(profiles, member)).join(', ')) }));

// ---- One conversation ----

// Who is in is what the app says, and what its operations tell shows only how
// it came to be. Whoever goes is told of it before, since nothing reaches them after.
function conversationFrom({ topicId, members, ops, hasOlder, group, isUnknown = false }) {
	const takenBack = new Set(ops.filter(op => op.type === 'delete-message').map(op => op.payload.message));
	let shown = ops.filter(op => op.type !== 'delete-message' && !takenBack.has(op.hash));
	const isIn = members.some(({ member }) => member === myId);
	const lastOfMe = shown.findLastIndex(({ type, author, payload }) => type === 'tell-membership' && (payload.change === 'left' ? author : payload.member) === myId);
	const wasToldToBeOut = lastOfMe >= 0 && shown[lastOfMe].payload.change !== 'added';
	if (!isIn && wasToldToBeOut) shown = shown.slice(0, lastOfMe + 1);
	return {
		topicId,
		members,
		shown,
		hasOlder,
		isIn,
		isUnknown: isUnknown && members.length === 0,
		// Opening the tool, the app takes a moment to say who is in: nobody yet does not mean out.
		isOut: !isIn && (members.length > 0 || wasToldToBeOut),
		isAdmin: members.some(({ member, access }) => member === myId && access === 'manage'),
		...group,
		isGroup: group.isGroup || members.length > 2,
	};
}

/** Calls `onChange` with who is in a conversation and its newest messages, once all of it is read. */
export function followConversation(topicId, onChange) {
	const read = { topicId };
	const change = more => {
		Object.assign(read, more);
		if (read.members && read.ops && read.group) onChange(conversationFrom(read));
	};
	const history = openHistory(topicId, change);
	const stopGroup = followGroup(topicId, group => change({ group }));
	const stopMembers = topicMembers(topicId, members => change({ members }));
	// Of one that this device is not in, nothing else ever comes.
	listTopics().then(topics => {
		if (!topics.some(({ id }) => id === topicId)) change({ members: [], ops: [], group: {}, isUnknown: true });
	});
	return {
		older: history.older,
		close() {
			history.close();
			stopGroup();
			stopMembers();
		},
	};
}

/** Naming the last one seen keeps an operation after it, whatever the clocks say. */
export const afterLastOf = ({ shown }) => (shown.length > 0 ? { after: shown.at(-1).hash } : {});

// ---- All of them ----

const conversations = new Map();
let showConversations = () => {};

/** Calls `show` with every conversation, by topic, whenever one changes. */
export function onConversationsChanged(show) {
	showConversations = () => show(new Map(conversations));
	showConversations();
}

/** Nothing says that this device is in another conversation: whoever starts or joins one calls this. */
export async function listConversations() {
	for (const { kind, id, topicType } of await listTopics()) {
		if (kind !== 'space' || topicType !== 'conversations' || conversations.has(id)) continue;
		conversations.set(id, null);
		followConversation(id, conversation => {
			conversations.set(id, conversation);
			showConversations();
		});
	}
}

export const conversationWith = person =>
	[...conversations.values()].find(one => one?.isIn && !one.isGroup && one.members.length === 2 && one.members.some(({ member }) => member === person));

/** Resolves with the topic of a new conversation, or nothing if nobody could be added to it. `group` is what it is called and looks like, for more than two. */
export async function startConversation(chosen, { people, profiles, access = 'write', group }) {
	try {
		const topicId = await createSpace('conversations');
		const left = await addPeople(topicId, chosen, people, access);
		if (left.length > 0) sayWhoWasLeft(profiles, left);
		if (left.length === chosen.length) return null;
		if (group) await startGroup(topicId, group);
		await listConversations();
		return topicId;
	} catch (error) {
		sayItWasNotSaved(error);
		return null;
	}
}

async function startGroup(topicId, { name, picture }) {
	try {
		const blobs = picture ? [await storeBlob(picture, 'image/jpeg', { topic: topicId })] : [];
		await createOperation(topicId, 'start-group', name ? { name } : {}, { blobs });
	} catch (error) {
		// The conversation is there all the same, and its page can name it.
		sayItWasNotSaved(error);
	}
}

// ---- Who is in a group ----

/** Resolves with whether they are out. Their own person may always go; others, only an admin removes them. */
export async function takeOut(conversation, member) {
	const { topicId } = conversation;
	const change = member === myId ? { change: 'left' } : { change: 'removed', member };
	let told;
	try {
		told = await createOperation(topicId, 'tell-membership', { ...change, ...afterLastOf(conversation) });
		await removeMember(topicId, member);
		return true;
	} catch (error) {
		sayItWasNotSaved(error);
		if (told) await write(topicId, 'delete-message', { message: told });
		return false;
	}
}

export async function addToConversation(conversation, chosen, { people, profiles, access }) {
	const { topicId } = conversation;
	const left = await addPeople(topicId, chosen, people, access);
	if (left.length > 0) sayWhoWasLeft(profiles, left);
	let last = afterLastOf(conversation);
	for (const member of chosen.filter(one => !left.includes(one))) {
		try {
			last = { after: await createOperation(topicId, 'tell-membership', { change: 'added', member, ...last }) };
		} catch (error) {
			// They are in all the same: only the line that says it is missing.
			console.warn(error);
		}
	}
}

// ---- What it is called and looks like ----

export function titleOf(profiles, { name, members, isGroup }) {
	if (name) return name;
	const others = members.filter(({ member }) => member !== myId);
	return others.map(({ member }) => nameOf(profiles, member)).join(', ') || (isGroup && members.length === 0 ? translate('group') : translate('only_you'));
}

/** A group's own picture, or the icon of one. */
export const groupPictureOf = ($h, picture) => $h`
	<span class="avatar display-inline-flex align-items-center justify-content-center flex-shrink-0 bg-color-primary" key=${`picture-${picture}`}>
		${theme === 'ios' ? $h`<i class="icon f7-icons">person_2_fill</i>` : $h`<i class="icon material-icons">group</i>`}
		${picture && $h`<img src=${picture} alt="" @error=${loadAgainInAMoment} />`}
	</span>`;

// A picture arrives after the operation that names it.
function loadAgainInAMoment({ target }) {
	setTimeout(() => {
		if (target.isConnected) target.src = target.src;
	}, 2000);
}

export function pictureOf($h, profiles, { isGroup, picture, members }) {
	if (isGroup) return groupPictureOf($h, picture && blobUrl(picture));
	return avatarOf($h, profiles, members.find(({ member }) => member !== myId)?.member ?? myId);
}

/** What an operation about the group says happened, in a line of the conversation. */
export function sentenceOf(profiles, { type, author, payload }) {
	const mine = author === myId;
	const who = nameOf(profiles, author);
	const group = payload.name?.trim();
	if (type === 'start-group' && group) return mine ? translate('you_created_group_named', { group }) : translate('someone_created_group_named', { who, group });
	if (type === 'start-group') return mine ? translate('you_created_group') : translate('someone_created_group', { who });
	if (type === 'edit-group' && group) return mine ? translate('you_renamed_group', { group }) : translate('someone_renamed_group', { who, group });
	if (type === 'edit-group') return mine ? translate('you_changed_picture') : translate('someone_changed_picture', { who });
	if (payload.change === 'left') return mine ? translate('you_left') : translate('someone_left', { who });
	const member = nameOf(profiles, payload.member);
	if (payload.change === 'added') {
		if (payload.member === myId) return translate('someone_added_you', { who });
		return mine ? translate('you_added', { member }) : translate('someone_added', { who, member });
	}
	if (payload.member === myId) return translate('someone_removed_you', { who });
	return mine ? translate('you_removed', { member }) : translate('someone_removed', { who, member });
}
