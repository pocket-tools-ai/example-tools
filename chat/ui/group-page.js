import { createOperation, language, me, storeBlob, translate } from './__api.js';
import { afterLastOf, conversationWith, followConversation, peopleOf, pictureOf, startConversation, takeOut, titleOf } from './conversations.js';
import { choosePicture } from './picture.js';
import { avatarOf, nameOf, profilesOf } from './lib/profiles.js';
import {
	confirmDestructive,
	detailNavbarClass,
	emptyScreen,
	escaped,
	leaveIfStillHere,
	sayItWasNotSaved,
	write,
} from './lib/screens.js';

const myId = await me();

/** A group: its picture and name, who is in it, and the way out. */
export async function GroupPage(props, context) {
	const { $h, $f7, $f7router, $el, $on, $ref, $theme, $onMounted, $onUpdated, $onBeforeUnmount } = context;
	const topicId = decodeURIComponent(props.topicId);
	const { people } = await peopleOf(context);
	const { profiles } = await profilesOf(context);
	const conversation = $ref(null);
	const working = $ref(false);
	const { close } = followConversation(topicId, now => (conversation.value = now));
	let menu = null;
	$onBeforeUnmount(() => {
		close();
		menu?.close();
	});

	// A second tap while the first is being done does nothing.
	const oneAtATime = async work => {
		if (working.value) return;
		working.value = true;
		await work();
		working.value = false;
	};

	const lastEdit = () => conversation.value.lastEdit && { replaces: conversation.value.lastEdit };

	// ---- Its name ----

	// Touching the name is enough to change it, and leaving it saves it. The field
	// is filled here and not as it is drawn, so that no redraw writes over what is
	// being typed.
	const nameField = () => $el.value?.[0]?.querySelector('#group-title');
	let isNameUnsaved = false;
	let nameBeingSaved = null;

	const showName = () => {
		const field = nameField();
		if (!field) return;
		const name = conversation.value.name ?? '';
		if (!isNameUnsaved && field.value !== name) field.value = name;
		$f7.input.resizeTextarea(field);
	};
	$onMounted(showName);
	$onUpdated(showName);

	const typedName = () => (isNameUnsaved = true);
	const saveName = async () => {
		const field = nameField();
		if (!field || !isNameUnsaved) return;
		// Pasted, it may come in several lines.
		const textOf = ({ value }) => value.trim().replace(/\s+/g, ' ');
		const name = textOf(field);
		if (name === nameBeingSaved) return;
		if (!name || name === conversation.value.name) {
			isNameUnsaved = false;
			return showName();
		}
		nameBeingSaved = name;
		const saved = await write(topicId, 'edit-group', { name, ...lastEdit(), ...afterLastOf(conversation.value) });
		nameBeingSaved = null;
		if (saved && textOf(field) === name) {
			isNameUnsaved = false;
			showName();
		}
	};
	const saveNameOnEnter = event => {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		event.target.blur();
	};
	// Going back may take the field away before it loses the focus.
	$on('pageBeforeOut', saveName);

	// ---- Its picture ----

	const changePicture = ({ target }) =>
		oneAtATime(async () => {
			const picture = await choosePicture(target);
			if (!picture) return;
			try {
				const blob = await storeBlob(picture.blob, 'image/jpeg', { topic: topicId });
				await createOperation(topicId, 'edit-group', { ...lastEdit(), ...afterLastOf(conversation.value) }, { blobs: [blob] });
			} catch (error) {
				sayItWasNotSaved(error);
			}
		});

	// ---- Who is in ----

	const writeTo = member =>
		oneAtATime(async () => {
			const to = conversationWith(member)?.topicId ?? (await startConversation([member], { people: people.value, profiles: profiles.value }));
			if (to) $f7router.navigate(`/conversation/${encodeURIComponent(to)}/`);
		});

	const askToRemove = member =>
		confirmDestructive({
			title: translate('remove_person_title', { name: escaped(nameOf(profiles.value, member)) }),
			text: translate('remove_person_text'),
			action: translate('remove_person'),
			onConfirm: () =>
				oneAtATime(async () => {
					const isStillIn = conversation.value.members.some(one => one.member === member);
					if (isStillIn) await takeOut(conversation.value, member);
				}),
		});

	const askToLeave = () => {
		const { members } = conversation.value;
		const others = members.filter(({ member }) => member !== myId);
		const leavesNoAdmin = conversation.value.isAdmin && others.length > 0 && !others.some(({ access }) => access === 'manage');
		confirmDestructive({
			title: translate('leave_group_title'),
			text: leavesNoAdmin
				? translate('leave_as_last_admin')
				: translate('leave_group_text'),
			action: translate('leave'),
			onConfirm: () => oneAtATime(async () => (await takeOut(conversation.value, myId)) && leaveIfStillHere(context)),
		});
	};

	const icon = (ios, md) => ($theme.ios ? `<i class="icon f7-icons">${ios}</i>` : `<i class="icon material-icons">${md}</i>`);
	const choicesFor = member => [
		...(people.value.has(member) ? [{ text: translate('write_privately'), icon: icon('bubble_left', 'chat_bubble_outline'), onClick: () => writeTo(member) }] : []),
		...(conversation.value.isAdmin ? [{ text: translate('remove_from_group'), color: 'red', icon: icon('person_badge_minus', 'person_remove'), onClick: () => askToRemove(member) }] : []),
	];

	const openMenu = ({ target }, member) => {
		const choices = choicesFor(member);
		if (menu || choices.length === 0) return;
		menu = $f7.actions.create(
			$theme.ios
				? { buttons: [[{ text: escaped(nameOf(profiles.value, member)), label: true }, ...choices], [{ text: translate('cancel'), strong: true }]] }
				: { targetEl: target.closest('li').querySelector('.item-title'), forceToPopover: true, backdrop: false, cssClass: 'member-menu', buttons: choices },
		);
		menu.on('closed', () => (menu = null));
		menu.open();
	};

	const memberRow = ({ member, access }) => {
		const isMe = member === myId;
		const row = $h`
			<div class="item-media">${avatarOf($h, profiles.value, member)}</div>
			<div class="item-inner">
				<div class="item-title">${isMe ? translate('you') : nameOf(profiles.value, member)}</div>
				${access === 'manage' && $h`<div class="item-after">${translate('is_admin')}</div>`}
			</div>`;
		return isMe
			? $h`<li key=${member}><div class="item-content">${row}</div></li>`
			: $h`<li key=${member}><a href="#" class="item-link item-content member" @click.prevent=${event => openMenu(event, member)}>${row}</a></li>`;
	};

	// Oneself first, then who can change who is in.
	const inOrderOfNames = members =>
		[...members].sort(
			(a, b) =>
				(b.member === myId) - (a.member === myId) ||
				(b.access === 'manage') - (a.access === 'manage') ||
				nameOf(profiles.value, a.member).localeCompare(nameOf(profiles.value, b.member), language),
		);

	const group = now => $h`
		<div class="block text-align-center margin-bottom-half">
			<label class="group-picture" id="group-picture">
				${pictureOf($h, profiles.value, now)}
				<span class="button">${now.picture ? translate('change_photo') : translate('add_photo')}</span>
				<input type="file" accept="image/*" hidden @change=${changePicture} />
			</label>
		</div>
		<div class="block-title block-title-large detail-title input text-align-center margin-top-half">
			<textarea class="resizable text-align-center" id="group-title" rows="1" maxlength="60" enterkeyhint="done" placeholder=${translate('group_name')} aria-label=${translate('group_name')}
				@input=${typedName} @keydown=${saveNameOnEnter} @blur=${saveName}></textarea>
		</div>
		<div class="block-title" id="member-count">${translate('people', { count: now.members.length })}</div>
		<div class="list list-strong inset list-dividers-ios no-chevron"><ul id="members">
			${now.isAdmin &&
			$h`<li key="add">
				<a href=${`/conversation/${encodeURIComponent(topicId)}/add/`} class="item-link item-content" id="add-members">
					<div class="item-media"><span class="avatar display-inline-flex align-items-center justify-content-center bg-color-primary">
						${$theme.ios ? $h`<i class="icon f7-icons">plus</i>` : $h`<i class="icon material-icons">person_add</i>`}
					</span></div>
					<div class="item-inner"><div class="item-title">${translate('add_people')}</div></div>
				</a>
			</li>`}
			${inOrderOfNames(now.members).map(memberRow)}
		</ul></div>
		<div class="list list-strong inset"><ul>
			<li><a href="#" class="list-button color-red" id="leave" @click.prevent=${askToLeave}>${translate('leave_group')}</a></li>
		</ul></div>`;

	return () => {
		const now = conversation.value;
		return $h`
		<div class="page" data-name="group">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${now?.isIn && titleOf(profiles.value, now)}</div>
				</div>
			</div>
			<div class="page-content">
				${now?.isIn && group(now)}
				${now?.isUnknown && emptyScreen($h, { id: 'not-in', iosIcon: 'person_crop_circle_badge_xmark', mdIcon: 'person_off', text: translate('not_in_group_yet') })}
				${now?.isOut && emptyScreen($h, { id: 'out', iosIcon: 'person_crop_circle_badge_xmark', mdIcon: 'person_off', text: translate('no_longer_in_group') })}
			</div>
		</div>`;
	};
}
