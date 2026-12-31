import { joinSpace, language, manifest, me, myKeyBundle, readOnly, topicLogs, translate } from './__api.js';
import {
	afterLastOf,
	followConversation,
	listConversations,
	onConversationsChanged,
	peopleFrom,
	peopleOf,
	peopleTopic,
	pictureOf,
	sentenceOf,
	titleOf,
} from './conversations.js';
import { GroupPage } from './group-page.js';
import { inOrder } from './lib/logs.js';
import { avatarOf, introduceMyself, nameOf, offerToIntroduceMyself, profilesOf, refreshMyProfile } from './lib/profiles.js';
import { emptyScreen, firstNavbarClass, navbarClass, startApp, write } from './lib/screens.js';
import { PeoplePopup } from './people-popup.js';

const { name } = await manifest();
document.title = name;

const myId = await me();

// ---- When ----

const writtenAt = ({ timestamp }) => new Date(timestamp / 1000);
const hourOf = message => writtenAt(message).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' });
const isSameDay = (one, other) => one.toDateString() === other.toDateString();

function dayTitleOf(message) {
	const day = writtenAt(message);
	const now = new Date();
	if (isSameDay(day, now)) return translate('today');
	if (isSameDay(day, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return translate('yesterday');
	const year = day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' };
	return day.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long', ...year });
}

const shortTimeOf = message =>
	isSameDay(writtenAt(message), new Date()) ? hourOf(message) : writtenAt(message).toLocaleDateString(language, { day: 'numeric', month: 'short' });

const publishMyKeyBundle = async () => write(peopleTopic, 'introduce', { bundle: await myKeyBundle() });

// ---- The conversations ----

async function Conversations(props, context) {
	const { $h, $f7router, $ref, $theme, $onMounted, $onUpdated } = context;
	const { people } = await peopleOf(context);
	const { profiles } = await profilesOf(context);
	await listConversations();
	// Nothing is awaited from here on: a ref that changes before the first
	// drawing breaks Framework7's redraws for good.
	const conversations = $ref(new Map());
	onConversationsChanged(now => (conversations.value = now));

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

	const beginningOf = ({ shown, isGroup }) => {
		const last = shown.at(-1);
		if (!last) return translate('no_messages');
		if (last.type !== 'send') return sentenceOf(profiles.value, last);
		if (last.author === myId) return translate('you_said', { text: last.payload.text });
		return isGroup ? `${nameOf(profiles.value, last.author)}: ${last.payload.text}` : last.payload.text;
	};

	const row = conversation => $h`
		<li key=${conversation.topicId}>
			<a href=${`/conversation/${encodeURIComponent(conversation.topicId)}/`} class="item-link item-content conversation">
				<div class="item-media">${pictureOf($h, profiles.value, conversation)}</div>
				<div class="item-inner">
					<div class="item-title-row">
						<div class="item-title">${titleOf(profiles.value, conversation)}</div>
						<div class="item-after">${conversation.shown.length > 0 && shortTimeOf(conversation.shown.at(-1))}</div>
					</div>
					<div class="item-text">${beginningOf(conversation)}</div>
				</div>
			</a>
		</li>`;

	return () => {
		// Anyone can write an invite to nowhere: until someone in it has added
		// this device, a conversation does not show. Nor one that nobody could be added to.
		const isWorthShowing = one => one?.isOut || (one?.isIn && (one.isGroup || one.members.length > 1 || one.shown.length > 0));
		const latest = ({ shown }) => shown.at(-1)?.timestamp ?? Infinity;
		const listed = [...conversations.value.values()].filter(isWorthShowing).sort((a, b) => latest(b) - latest(a));
		return $h`
		<div class="page" data-name="conversations">
			<div class=${firstNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios &&
					$h`<div class="right"><a href="#" class="link icon-only" id="add-button" aria-label=${translate('new_conversation')} @click.prevent=${choosePeople}><i class="icon f7-icons">square_pencil</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			$h`<div class="fab fab-right-bottom">
				<a href="#" id="add-button" aria-label=${translate('new_conversation')} @click.prevent=${choosePeople}><i class="icon material-icons">edit</i></a>
			</div>`}
			<div class="page-content">
				${listed.length > 0
					? $h`<div class=${`list media-list list-strong inset list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul id="conversations">${listed.map(row)}</ul></div>`
					: emptyScreen($h, { id: 'empty', iosIcon: 'bubble_left_bubble_right', mdIcon: 'forum', text: readOnly ? translate('conversations_need_the_app') : translate('empty') })}
			</div>
		</div>`;
	};
}

// ---- One conversation ----

async function Conversation(props, context) {
	const { $h, $f7, $el, $on, $ref, $theme, $tick, $onBeforeUpdate, $onUpdated, $onBeforeUnmount } = context;
	const topicId = decodeURIComponent(props.topicId);
	const { profiles } = await profilesOf(context);
	const now = $ref(null);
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
	const keepPlace = () => {
		const box = content();
		if (!box) return;
		if (atBottom) box.scrollTop = box.scrollHeight;
		else if (messageInView?.element.isConnected) box.scrollTop += topOf(messageInView.element) - messageInView.top;
		readOlderNearTop();
	};
	$onUpdated(keepPlace);
	// Under the group's page it cannot scroll to what came meanwhile.
	$on('pageBeforeIn', keepPlace);

	let isReadingOlder = false;
	const readOlder = async () => {
		if (isReadingOlder || !now.value?.hasOlder) return;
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
		const bar = $el.value.find('.messagebar')[0];
		const input = bar.querySelector('#message-text');
		const text = input.value.trim();
		if (!text || sending.value) return;
		sending.value = true;
		atBottom = true;
		// The next one can be typed while this one is sent.
		$f7.messagebar.clear(bar);
		const isSent = await write(topicId, 'send', { text, ...afterLastOf(now.value) });
		if (!isSent && bar.isConnected) $f7.messagebar.setValue(bar, [text, input.value].filter(Boolean).join('\n'));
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
					text: translate('remove_for_everyone'),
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
		const follows = (one, other) => one?.type === 'send' && other?.type === 'send' && one.author === other.author && isSameDay(writtenAt(one), writtenAt(other));
		const first = !before || !follows(before, message);
		const last = !after || !follows(message, after);
		const showsWho = !mine && now.value.isGroup;
		const classes = ['message', mine ? 'message-sent' : 'message-received'];
		if (first) classes.push('message-first');
		if (last) classes.push('message-last', 'message-tail');
		return $h`
			<div key=${message.hash} class=${classes.join(' ')}>
				${showsWho && $h`<div class="message-avatar">${avatarOf($h, profiles.value, message.author)}</div>`}
				<div class="message-content">
					${first && showsWho && $h`<div class="message-name">${nameOf(profiles.value, message.author)}</div>`}
					<div class="message-bubble" @taphold=${event => mine && openMenu(event, message)} @contextmenu=${event => mine && openMenu(event, message)}><div class="message-text">${message.payload.text}</div></div>
					${last && $h`<div class="message-footer margin-vertical-half">${hourOf(message)}</div>`}
				</div>
			</div>`;
	}

	return () => {
		const { shown = [], hasOlder, isIn, isOut, isUnknown, isAdmin, isGroup } = now.value ?? {};
		const title = now.value && !isUnknown && titleOf(profiles.value, now.value);
		const hasMessages = shown.some(({ type }) => type === 'send');
		const nothingSaid =
			isIn && !hasMessages && !hasOlder &&
			emptyScreen($h, { id: 'no-messages', iosIcon: 'lock', mdIcon: 'lock_outline', text: translate('only_those_here_read_it') });
		return $h`
		<div class="page" data-name="conversation">
			<div class=${navbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title" id="conversation-title">
						${isGroup && isIn
							? $h`<a href=${`/conversation/${encodeURIComponent(topicId)}/group/`} class="display-flex align-items-center" id="open-group">
								${pictureOf($h, profiles.value, now.value)}
								<span>${title}</span>
							</a>`
							: title}
					</div>
					${isAdmin &&
					$h`<div class="right">
						<a href=${`/conversation/${encodeURIComponent(topicId)}/add/`} class="link icon-only" id="add-people" aria-label=${translate('add_people')}>
							<i class="icon f7-icons if-not-md">person_badge_plus</i>
							<i class="icon material-icons md-only">person_add</i>
						</a>
					</div>`}
				</div>
			</div>
			${isIn &&
			$h`<div class="toolbar messagebar messagebar-init" key="messagebar">
				<div class="toolbar-inner">
					<div class="messagebar-area"><textarea class="resizable" id="message-text" maxlength="4000" enterkeyhint="send" @keydown=${sendOnEnter} placeholder=${translate('message')}></textarea></div>
					<div class="toolbar-pane">
						<a href="#" class=${sending.value ? 'link icon-only disabled' : 'link icon-only'} id="send" aria-label=${translate('send')} @click.prevent=${send}>
							<i class="icon f7-icons if-not-md">arrow_up</i>
							<i class="icon material-icons md-only">send</i>
						</a>
					</div>
				</div>
			</div>`}
			${isOut &&
			$h`<div class="toolbar toolbar-bottom" id="out" key="out">
				<div class="toolbar-inner justify-content-center">${translate('no_longer_in_group_bar')}</div>
			</div>`}
			<div class="page-content messages-content infinite-scroll-content infinite-scroll-top" key="content" @scroll=${scrolled} @infinite=${readOlder}>
				${isUnknown && $h`<div class="block text-align-center" id="not-in">${translate('not_in_conversation_yet')}</div>`}
				${hasOlder && $h`<div class="preloader infinite-scroll-preloader" id="older" key="older"></div>`}
				${shown.length > 0 &&
				$h`<div class=${`messages ${$theme.md && hasMessages ? 'justify-content-flex-end' : ''}`} key="messages">
					${shown.map((op, at) => [
						(at === 0 || !isSameDay(writtenAt(shown[at - 1]), writtenAt(op))) &&
							$h`<div class="messages-title" key=${`day-${op.hash}`}><b>${dayTitleOf(op)}</b></div>`,
						op.type === 'send'
							? bubble(op, shown[at - 1], shown[at + 1])
							: $h`<div class="messages-title padding-horizontal happened" key=${op.hash}>${sentenceOf(profiles.value, op)}</div>`,
					])}
					${nothingSaid}
				</div>`}
				${shown.length === 0 && nothingSaid}
			</div>
		</div>`;
	};
}

startApp({
	touch: { tapHold: true },
	routes: [
		{ path: '/', component: Conversations },
		{ path: '/new/', popup: { component: PeoplePopup } },
		{ path: '/conversation/:topicId/', component: Conversation },
		{ path: '/conversation/:topicId/group/', component: GroupPage },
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

// On opening, since only who has said who they are can be written to.
refreshMyProfile().then(offerToIntroduceMyself);
