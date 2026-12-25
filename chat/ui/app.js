import {
	addMember,
	createOperation,
	createSpace,
	getMembers,
	joinSpace,
	listTopics,
	manifest,
	me,
	myKeyBundle,
	offerApp,
	readOnly,
	removeMember,
	showingRoute,
	topic,
	topicLogs,
	topicMembers,
} from './__api.js';
import { openHistory } from './lib/history.js';
import { inOrder, topicStores } from './lib/logs.js';
import { avatarOf, introduceMyself, nameOf, offerToIntroduceMyself, profilesOf, refreshMyProfile } from './lib/profiles.js';

const { name } = await manifest();
document.title = name;

const myId = await me();
const peopleTopic = await topic('people');

// ---- People: in public, so that anyone can be added to a conversation ----

function peopleFrom(ops) {
	const byAuthor = new Map();
	for (const op of ops) {
		if (op.type === 'introduce') byAuthor.set(op.author, op.payload);
	}
	return byAuthor;
}

const peopleOf = topicStores('people', { people: peopleFrom });

// A conversation is called after the others in it.
function titleOf(profiles, members) {
	if (members.length === 0) return '';
	const others = members.filter(({ member }) => member !== myId);
	return others.map(({ member }) => nameOf(profiles, member)).join(', ') || 'Només tu';
}

// With one other person it is clear who writes.
const isGroup = members => members.length > 2;

// ---- When ----

const writtenAt = ({ timestamp }) => new Date(timestamp / 1000);
const hourOf = message => writtenAt(message).toLocaleTimeString('ca', { hour: '2-digit', minute: '2-digit' });
const isSameDay = (one, other) => one.toDateString() === other.toDateString();

function dayTitleOf(message) {
	const day = writtenAt(message);
	const now = new Date();
	if (isSameDay(day, now)) return 'Avui';
	if (isSameDay(day, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Ahir';
	const year = day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' };
	return day.toLocaleDateString('ca', { weekday: 'long', day: 'numeric', month: 'long', ...year });
}

const shortTimeOf = message =>
	isSameDay(writtenAt(message), new Date()) ? hourOf(message) : writtenAt(message).toLocaleDateString('ca', { day: 'numeric', month: 'short' });

// ---- Writing ----

const toast = text => app.toast.show({ text, closeTimeout: 3500 });

function failed(error) {
	console.warn(error);
	// Only looking, the app was offered instead.
	if (!readOnly) toast('No s’ha pogut desar');
}

// The screen changes when the operation comes back through the log, not here.
async function write(topicId, opType, payload) {
	try {
		await createOperation(topicId, opType, payload);
		return true;
	} catch (error) {
		failed(error);
		return false;
	}
}

const publishMyKeyBundle = async () => write(peopleTopic, 'introduce', { bundle: await myKeyBundle() });

// Adds each of them, and gives back who could not be: what others need to
// add someone runs out if that person does not open the tool for long.
async function addPeople(topicId, members, people) {
	const left = [];
	const before = new Set((await getMembers(topicId)).map(({ member }) => member));
	for (const member of members) {
		try {
			const added = await addMember(topicId, people.get(member).bundle, 'write');
			// Anyone can publish anyone's bundle as theirs.
			if (added !== member) {
				if (!before.has(added)) await removeMember(topicId, added);
				throw new Error('the bundle is someone else’s');
			}
			await createOperation(peopleTopic, 'invite', { conversation: topicId, member });
		} catch (error) {
			console.warn(error);
			left.push(member);
		}
	}
	return left;
}

// ---- Dialogs ----

// Framework7's dialogs take markup, unlike `$h`: what people typed is escaped
// before it goes in one.
const escaped = text => text.replace(/[&<>"]/g, character => `&#${character.charCodeAt()};`);

// ---- Bars ----

const saveClass = ($theme, ready) =>
	`${$theme.md ? 'button button-fill button-round margin-right' : 'link'} ${ready ? '' : 'disabled'}`;

// Material's top app bar is the page's own ground until the page scrolls
// under it; iOS's bar is always there.
const navbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar');
// The first page of an iOS app has a large title that shrinks as it scrolls.
const firstNavbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar navbar-large');

// ---- The conversations ----

function messagesFrom(ops) {
	const deleted = new Set(ops.filter(op => op.type === 'delete-message').map(op => op.payload.message));
	return ops.filter(op => op.type === 'send' && !deleted.has(op.hash));
}

/** Calls `onChange` with who is in a conversation and its newest messages. */
function followConversation(topicId, onChange) {
	let now = { topicId, members: [], messages: [], hasOlder: false, isRead: false };
	const change = more => onChange((now = { ...now, ...more }));
	const history = openHistory(topicId, ({ ops, hasOlder }) => change({ messages: messagesFrom(ops), hasOlder, isRead: true }));
	const stopMembers = topicMembers(topicId, members => change({ members }));
	return {
		older: history.older,
		close() {
			history.close();
			stopMembers();
		},
	};
}

// Nothing says that this device is in another conversation: whoever starts or
// joins one calls this, set by the list, which stays under every other screen.
let listConversations = async () => {};

async function Conversations(props, context) {
	const { $h, $f7router, $ref, $theme, $onMounted, $onUpdated, $onBeforeUnmount } = context;
	const { people } = await peopleOf(context);
	const { profiles } = await profilesOf(context);
	const conversations = $ref(new Map());
	const followed = new Map();

	listConversations = async () => {
		for (const { kind, id, topicType } of await listTopics()) {
			if (kind !== 'space' || topicType !== 'conversations' || followed.has(id)) continue;
			followed.set(id, followConversation(id, now => (conversations.value = new Map(conversations.value).set(id, now))));
		}
	};
	await listConversations();
	$onBeforeUnmount(() => followed.forEach(({ close }) => close()));

	// Whoever has said who they are can be written to.
	let publishing = false;
	const letOthersWriteToMe = async () => {
		if (readOnly || publishing || !profiles.value.has(myId) || people.value.has(myId)) return;
		publishing = true;
		await publishMyKeyBundle();
		publishing = false;
	};
	$onMounted(letOthersWriteToMe);
	$onUpdated(letOthersWriteToMe);

	const choosePeople = async () => {
		if (await introduceMyself()) $f7router.navigate('/new/');
	};

	const beginningOf = (message, members) => {
		if (!message) return 'Encara no hi ha cap missatge';
		if (message.author === myId) return `Tu: ${message.payload.text}`;
		return isGroup(members) ? `${nameOf(profiles.value, message.author)}: ${message.payload.text}` : message.payload.text;
	};

	const pictureOf = members =>
		isGroup(members)
			? $h`<span class="avatar bg-color-primary">${$theme.ios ? $h`<i class="icon f7-icons">person_2_fill</i>` : $h`<i class="icon material-icons">group</i>`}</span>`
			: avatarOf($h, profiles.value, members.find(({ member }) => member !== myId)?.member ?? myId);

	const row = ({ topicId, members, messages }) => $h`
		<li key=${topicId}>
			<a href=${`/conversation/${encodeURIComponent(topicId)}/`} class="item-link item-content conversation">
				<div class="item-media">${pictureOf(members)}</div>
				<div class="item-inner">
					<div class="item-title-row">
						<div class="item-title">${titleOf(profiles.value, members)}</div>
						<div class="item-after">${messages.length > 0 && shortTimeOf(messages.at(-1))}</div>
					</div>
					<div class="item-text">${beginningOf(messages.at(-1), members)}</div>
				</div>
			</a>
		</li>`;

	return () => {
		// Anyone can write an invite to nowhere: until someone in it has added
		// this device, a conversation has no members and does not show.
		const latest = ({ messages }) => messages.at(-1)?.timestamp ?? Infinity;
		const shown = [...conversations.value.values()].filter(({ members }) => members.length > 0).sort((a, b) => latest(b) - latest(a));
		return $h`
		<div class="page" data-name="conversations">
			<div class=${firstNavbarClass($theme)}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios &&
					!readOnly &&
					$h`<div class="right"><a href="#" class="link icon-only" id="add-button" aria-label="Conversa nova" @click.prevent=${choosePeople}><i class="icon f7-icons">square_pencil</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			!readOnly &&
			$h`<div class="fab fab-right-bottom">
				<a href="#" id="add-button" aria-label="Conversa nova" @click.prevent=${choosePeople}><i class="icon material-icons">edit</i></a>
			</div>`}
			<div class="page-content">
				${shown.length > 0
					? $h`<div class=${`list media-list list-strong inset list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul id="conversations">${shown.map(row)}</ul></div>`
					: $h`<div class="empty display-flex flex-direction-column align-items-center justify-content-center text-align-center" id="empty">${$theme.ios ? $h`<i class="icon f7-icons">bubble_left_bubble_right</i>` : $h`<i class="icon material-icons">forum</i>`}
						${readOnly ? 'Les converses són privades: per veure les teves cal l’app.' : 'Encara no tens cap conversa. Toca el llapis per començar-ne una.'}
					</div>`}
			</div>
		</div>`;
	};
}

// ---- Choosing people: for a new conversation, or to add to one ----

async function PeoplePopup(props, context) {
	const { $h, $f7router, $ref, $theme, $onBeforeUnmount } = context;
	const existing = props.topicId && decodeURIComponent(props.topicId);
	const { people } = await peopleOf(context);
	const { profiles } = await profilesOf(context);
	const chosen = $ref([]);
	const members = $ref([]);
	const adding = $ref(false);
	const stopMembers = existing ? topicMembers(existing, now => (members.value = now)) : () => {};

	let gone = false;
	$onBeforeUnmount(() => {
		gone = true;
		stopMembers();
	});

	const toggle = member =>
		(chosen.value = chosen.value.includes(member) ? chosen.value.filter(one => one !== member) : [...chosen.value, member]);

	const add = async () => {
		if (chosen.value.length === 0 || adding.value) return;
		adding.value = true;
		try {
			const topicId = existing ?? (await createSpace('conversations'));
			const left = await addPeople(topicId, chosen.value, people.value);
			if (left.length > 0) {
				toast(`No s’ha pogut afegir ${escaped(left.map(member => nameOf(profiles.value, member)).join(', '))}. Que obri l’eina, i torna-ho a provar.`);
			}
			await listConversations();
			if (gone) return;
			// In place of this popup, so that going back is to the list.
			$f7router.back();
			if (!existing) app.once('popupClosed', () => app.views.main.router.navigate(`/conversation/${encodeURIComponent(topicId)}/`));
		} catch (error) {
			failed(error);
		}
		adding.value = false;
	};

	return () => {
		const inIt = new Set(members.value.map(({ member }) => member));
		const others = [...people.value.keys()].filter(member => member !== myId && !inIt.has(member));
		return $h`
		<div class="popup" id="people-popup">
			<div class="view"><div class="page">
				<div class=${navbarClass($theme)}>
					<div class="navbar-bg"></div>
					<div class="navbar-inner">
						<div class="left">
							<a href="#" class="link popup-close" aria-label="Cancel·la">
								<span class="if-not-md">Cancel·la</span>
								<i class="icon material-icons md-only">close</i>
							</a>
						</div>
						<div class="title">${existing ? 'Afegeix gent' : 'Amb qui?'}</div>
						<div class="right">
							<a href="#" class=${saveClass($theme, chosen.value.length > 0 && !adding.value)} id="people-add" @click.prevent=${add}>
								<b>${existing ? 'Afegeix' : 'Comença'}</b>
							</a>
						</div>
					</div>
				</div>
				<div class="page-content">
					${others.length > 0
						? $h`<div class="list list-strong-ios inset-ios list-dividers-ios"><ul id="people">
							${others.map(
								member => $h`<li key=${member}>
									<label class="item-checkbox item-checkbox-icon-start item-content">
										<input type="checkbox" checked=${chosen.value.includes(member)} @change=${() => toggle(member)} />
										<i class="icon icon-checkbox"></i>
										<div class="item-media">${avatarOf($h, profiles.value, member)}</div>
										<div class="item-inner"><div class="item-title">${nameOf(profiles.value, member)}</div></div>
									</label>
								</li>`,
							)}
						</ul></div>`
						: $h`<div class="empty display-flex flex-direction-column align-items-center justify-content-center text-align-center" id="nobody">${$theme.ios ? $h`<i class="icon f7-icons">person_2</i>` : $h`<i class="icon material-icons">group</i>`}${existing ? 'No hi ha ningú més per afegir.' : 'Encara no hi ha ningú més.'} Comparteix l’eina amb qui vulguis, i sortirà aquí quan l’obri.</div>`}
				</div>
			</div></div>
		</div>`;
	};
}

// ---- One conversation ----

async function Conversation(props, context) {
	const { $h, $f7, $el, $ref, $theme, $tick, $onBeforeUpdate, $onUpdated, $onBeforeUnmount } = context;
	const topicId = decodeURIComponent(props.topicId);
	const { people } = await peopleOf(context);
	const { profiles } = await profilesOf(context);
	const now = $ref({ members: [], messages: [], hasOlder: false, isRead: false });
	const sending = $ref(false);
	const { older, close } = followConversation(topicId, latest => (now.value = latest));
	$onBeforeUnmount(() => {
		close();
		menu?.close();
	});

	// The newest stays in view unless the person has scrolled up. Then the message
	// they are at stays in place: older ones may come both above and below it.
	let atBottom = true;
	let messageInView = null;
	const content = () => $el.value?.[0]?.querySelector('.messages-content');
	const topOf = element => element.getBoundingClientRect().top;
	const scrolled = ({ target }) => (atBottom = target.scrollHeight - target.scrollTop - target.clientHeight < 40);
	$onBeforeUpdate(() => {
		const box = content();
		const element = box && [...box.querySelectorAll('.message')].find(message => message.getBoundingClientRect().bottom > topOf(box));
		messageInView = element && { element, top: topOf(element) };
	});
	$onUpdated(() => {
		const box = content();
		if (!box) return;
		if (atBottom) box.scrollTop = box.scrollHeight;
		else if (messageInView?.element.isConnected) box.scrollTop += topOf(messageInView.element) - messageInView.top;
		readOlderNearTop();
	});

	let isReadingOlder = false;
	const readOlder = async () => {
		if (isReadingOlder || !now.value.hasOlder) return;
		isReadingOlder = true;
		await older();
		await $tick();
		isReadingOlder = false;
		readOlderNearTop();
	};
	// Framework7 asks for more only as the page scrolls. One that is not full does
	// not, nor one where what came went under its first message.
	const readOlderNearTop = () => {
		if (content()?.scrollTop < 50) readOlder();
	};

	const send = async () => {
		const input = $el.value[0].querySelector('#message-text');
		const text = input.value.trim();
		if (!text || sending.value) return;
		sending.value = true;
		atBottom = true;
		// Naming the one it follows keeps it after that, whatever the clocks say.
		const last = now.value.messages.at(-1);
		if (await write(topicId, 'send', { text, ...(last && { after: last.hash }) })) {
			$f7.messagebar.clear($el.value.find('.messagebar')[0]);
		}
		sending.value = false;
	};

	const sendOnEnter = event => {
		// Shift makes a new line, and while a word is being composed Enter ends it.
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		event.preventDefault();
		send();
	};

	// A long press or, with a mouse, the other button. Android says both.
	let menu = null;
	const openMenu = (event, message) => {
		event.preventDefault();
		if (menu) return;
		menu = $f7.actions.create({
			targetEl: event.target.closest('.message-bubble'),
			// At the message on a phone too, where it would come from the bottom.
			forceToPopover: true,
			// Android's menus leave the page as bright as it was.
			backdrop: $theme.ios,
			cssClass: 'message-menu',
			buttons: [
				{
					text: 'Esborra per a tothom',
					icon: $theme.ios ? '<i class="icon f7-icons">trash</i>' : '<i class="icon material-icons">delete</i>',
					onClick: () => write(topicId, 'delete-message', { message: message.hash }),
				},
			],
		});
		menu.on('closed', () => (menu = null));
		menu.open();
	};

	function bubble(message, before, after) {
		const mine = message.author === myId;
		const follows = (one, other) => one?.author === other?.author && isSameDay(writtenAt(one), writtenAt(other));
		const first = !before || !follows(before, message);
		const last = !after || !follows(message, after);
		const showsWho = !mine && isGroup(now.value.members);
		const classes = ['message', mine ? 'message-sent' : 'message-received'];
		if (first) classes.push('message-first');
		if (last) classes.push('message-last', 'message-tail');
		return $h`
			<div key=${message.hash} class=${classes.join(' ')}>
				${showsWho && $h`<div class="message-avatar">${avatarOf($h, profiles.value, message.author)}</div>`}
				<div class="message-content">
					${first && showsWho && $h`<div class="message-name">${nameOf(profiles.value, message.author)}</div>`}
					<div class="message-bubble" @taphold=${event => mine && openMenu(event, message)} @contextmenu=${event => mine && openMenu(event, message)}><div class="message-text">${message.payload.text}</div></div>
					${last && $h`<div class="message-footer margin-top-half">${hourOf(message)}</div>`}
				</div>
			</div>`;
	}

	return () => {
		const { members, messages, hasOlder, isRead } = now.value;
		const canAdd = members.some(({ member, access }) => member === myId && access === 'manage');
		return $h`
		<div class="page" data-name="conversation">
			<div class=${navbarClass($theme)}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label="Enrere"><i class="icon icon-back"></i></a></div>
					<div class="title" id="conversation-title">${titleOf(profiles.value, members)}</div>
					${canAdd &&
					$h`<div class="right">
						<a href=${`/conversation/${encodeURIComponent(topicId)}/add/`} class="link icon-only" id="add-people" aria-label="Afegeix gent">
							<i class="icon f7-icons if-not-md">person_badge_plus</i>
							<i class="icon material-icons md-only">person_add</i>
						</a>
					</div>`}
				</div>
			</div>
			${members.length > 0 &&
			$h`<div class="toolbar messagebar messagebar-init">
				<div class="toolbar-inner">
					<div class="messagebar-area"><textarea class="resizable" id="message-text" maxlength="4000" enterkeyhint="send" @keydown=${sendOnEnter} placeholder="Missatge"></textarea></div>
					<div class="toolbar-pane">
						<a href="#" class=${sending.value ? 'link icon-only disabled' : 'link icon-only'} id="send" aria-label="Envia" @click.prevent=${send}>
							<i class="icon f7-icons if-not-md">arrow_up</i>
							<i class="icon material-icons md-only">send</i>
						</a>
					</div>
				</div>
			</div>`}
			<div class="page-content messages-content infinite-scroll-content infinite-scroll-top" @scroll=${scrolled} @infinite=${readOlder}>
				${members.length === 0 && $h`<div class="block text-align-center" id="not-in">Encara no ets en aquesta conversa.</div>`}
				${hasOlder && $h`<div class="preloader infinite-scroll-preloader" id="older" key="older"></div>`}
				${messages.length > 0
					? $h`<div class=${`messages ${$theme.md ? 'justify-content-flex-end' : ''}`} key="messages">
						${messages.map((message, at) => [
							(at === 0 || !isSameDay(writtenAt(messages[at - 1]), writtenAt(message))) &&
								$h`<div class="messages-title" key=${`day-${message.hash}`}><b>${dayTitleOf(message)}</b></div>`,
							bubble(message, messages[at - 1], messages[at + 1]),
						])}
					</div>`
					: isRead &&
						members.length > 0 &&
						$h`<div class="empty display-flex flex-direction-column align-items-center justify-content-center text-align-center" id="no-messages" key="no-messages">${$theme.ios ? $h`<i class="icon f7-icons">lock</i>` : $h`<i class="icon material-icons">lock_outline</i>`}Encara no hi ha cap missatge. El que hi escriviu només ho podreu llegir els qui hi sou.</div>`}
			</div>
		</div>`;
	};
}

// Framework7 measures how far a page scrolls only as it opens, when it may still
// be empty, and then iOS's large title never shrinks: without it, it does.
document.addEventListener('scroll', ({ target }) => delete target.f7ScrollableDistance, true);

const app = new Framework7({
	el: '#app',
	// The look chosen in the app, which it puts in the tool's address.
	theme: new URLSearchParams(location.search).get('theme') ?? 'auto',
	darkMode: 'auto',
	touch: { tapHold: true },
	// Framework7's own buttons, which only the prompt for a name shows here.
	dialog: { buttonOk: 'Desa', buttonCancel: 'Cancel·la' },
	routes: [
		{ path: '/', component: Conversations },
		{ path: '/new/', popup: { component: PeoplePopup } },
		{ path: '/conversation/:topicId/', component: Conversation },
		{ path: '/conversation/:topicId/add/', popup: { component: PeoplePopup } },
	],
});

// ---- Whatever screen is open ----

// Being invited is enough to be in: whoever wrote it added this device. And
// what others need to add this one changes with time: they are told.
const joined = new Set();
let renewed = false;
if (!readOnly) {
	topicLogs(peopleTopic, async logs => {
		const ops = inOrder(logs);
		for (const { type, payload } of ops) {
			if (type !== 'invite' || payload.member !== myId || joined.has(payload.conversation)) continue;
			joined.add(payload.conversation);
			joinSpace('conversations', payload.conversation).then(() => listConversations(), console.warn);
		}
		const mine = peopleFrom(ops).get(myId);
		if (mine && !renewed) {
			renewed = true;
			if (mine.bundle !== (await myKeyBundle())) publishMyKeyBundle();
		}
	});
}

// The first screen is in: the loading screen goes.
app.once('pageInit', () => document.getElementById('loading')?.remove());

// On opening, since only who has said who they are can be written to.
refreshMyProfile().then(offerToIntroduceMyself);

// Opened from its link on the web, where only looking is possible: a bar
// along the bottom of every page says so, as the app's own bars look, and
// tapping it offers the app.
if (readOnly) {
	const bar = document.createElement('div');
	bar.className = 'toolbar toolbar-bottom';
	bar.id = 'read-only';
	bar.innerHTML = `
		<div class="toolbar-inner justify-content-center">
			<a href="#" class="link">
				<i class="icon f7-icons if-not-md">eye</i>
				<i class="icon material-icons md-only">visibility</i>
				<span class="margin-left-half">Només de lectura</span>
			</a>
		</div>`;
	bar.querySelector('a').addEventListener('click', event => {
		event.preventDefault();
		offerApp();
	});
	// Before the pages: Framework7 makes room for it under each of them.
	app.views.main.el.prepend(bar);
}

// Opened from one of its notifications, or from a link: at the route it
// named, once the first page is in. The router drops a move asked for while
// it still puts that one in.
const route = new URLSearchParams(location.search).get('route');
if (route) {
	app.once('pageInit', () => setTimeout(() => app.views.main.router.navigate(route)));
}
// A link to the tool opens where the person is.
// The path alone: the first page's address carries what the app put in it.
app.views.main.router.on('routeChanged', newRoute => showingRoute(newRoute.path));
