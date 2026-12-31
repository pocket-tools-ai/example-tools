/* global Framework7 */
import { allLogsForTopic, blobUrl, callOne, createOperation, getLog, me, readOnly, storeBlob, topic, translate } from '../__api.js';
import { topicStores } from './logs.js';

const myId = await me();
const profilesTopic = await topic('profiles');

function latestProfiles(ops) {
	const byAuthor = new Map();
	for (const { author, payload, blobs } of ops) byAuthor.set(author, { name: payload.name.trim(), avatar: blobs[0] });
	return byAuthor;
}

/** `const { profiles } = await profilesOf(context)`: a `Map` from the id of each person to their `{ name, avatar }`. */
export const profilesOf = topicStores('profiles', { profiles: latestProfiles });

// Anyone can take any name: two people with the same one are told apart by
// how their id begins.
export function nameOf(profiles, person) {
	if (person === myId) return 'tu';
	const name = profiles.get(person)?.name;
	if (!name) return translate('someone');
	const isShared = [...profiles].some(([other, profile]) => other !== person && profile.name === name);
	return isShared ? `${name} (${person.slice(0, 4)})` : name;
}

function initialsOf(name) {
	const words = name.split(/\s+/).filter(Boolean);
	const ends = words.length > 1 ? [words[0], words.at(-1)] : words;
	return ends.map(word => [...word][0]).join('').toUpperCase();
}

function colorOf(person) {
	let hue = 0;
	for (const character of person) hue = (hue * 31 + character.charCodeAt()) % 360;
	return `hsl(${hue} 45% 38%)`;
}

// A picture arrives after the operation that names it.
function loadAgainInAMoment({ target }) {
	const address = target.src;
	setTimeout(() => {
		if (target.isConnected && target.src === address) target.src = address;
	}, 2000);
}

/** Someone's picture, over their initials on a colour of their own, which show until there is one. */
export function avatarOf($h, profiles, person) {
	const { name = '', avatar } = profiles.get(person) ?? {};
	return $h`
		<span class="avatar display-inline-flex align-items-center justify-content-center flex-shrink-0" key=${`avatar-${person}`} style=${{ backgroundColor: colorOf(person) }} aria-hidden="true">
			${initialsOf(name) || '?'}
			${avatar && $h`<img key=${avatar} src=${blobUrl(avatar)} alt="" @error=${loadAgainInAMoment} />`}
		</span>`;
}

// ---- The person's own ----

async function myProfile() {
	const mine = (await allLogsForTopic(profilesTopic)).find(({ author }) => author === myId);
	if (!mine) return null;
	const [latest] = await getLog(profilesTopic, mine.logId, mine.length - 1, mine.length);
	return latestProfiles([latest]).get(myId);
}

async function publishIfChanged(name, avatarBase64) {
	const avatar = avatarBase64 && (await storeBlob(avatarBase64, 'image/jpeg', { topic: profilesTopic }));
	const published = await myProfile();
	// The same picture gives the same hash.
	if (published?.name === name && published.avatar === avatar) return;
	await createOperation(profilesTopic, 'set-profile', { name }, { blobs: avatar ? [avatar] : [] });
}

// Cut in the middle of an emoji, it could not be written.
const shortened = name => name.trim().slice(0, 40).replace(/[\ud800-\udbff]$/, '').trim();

/** Whether the app said who the person is, which they may not allow. */
async function copyProfileFromTheApp() {
	let identity;
	try {
		identity = await callOne('identity', {});
	} catch {
		return false;
	}
	const name = shortened(identity.name);
	if (!name) return false;
	await publishIfChanged(name, identity.avatar);
	return true;
}

const askForMyName = () =>
	new Promise(resolve => {
		Framework7.instance.dialog.prompt(
			translate('others_will_see_it'),
			translate('what_is_your_name'),
			value => resolve(shortened(value)),
			() => resolve(''),
		);
	});

function failed(error) {
	console.warn(error);
	Framework7.instance.toast.show({ text: translate('profile_not_saved'), closeTimeout: 2500 });
}

/**
 * For what cannot be done without others knowing who it is. Whoever has no
 * profile yet is asked for it: from the app, or writing a name if they do not
 * allow that. Resolves with whether there is one.
 */
export async function introduceMyself() {
	if (readOnly) return false;
	try {
		if ((await myProfile()) || (await copyProfileFromTheApp())) return true;
		const name = await askForMyName();
		if (name) await publishIfChanged(name);
		return name !== '';
	} catch (error) {
		failed(error);
		return false;
	}
}

let introduction;
/** For what can be done without: whoever says no is not asked again until the tool is opened again. */
export const offerToIntroduceMyself = () => (introduction ??= introduceMyself());

/** Copies again what the app says, for whoever has a profile here. Call it each time the tool opens. */
export async function refreshMyProfile() {
	if (readOnly) return;
	try {
		if (await myProfile()) await copyProfileFromTheApp();
	} catch (error) {
		// Nobody asked for it, and the next time it is tried again.
		console.warn(error);
	}
}
