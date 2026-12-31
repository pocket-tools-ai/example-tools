import { me, translate } from './__api.js';
import { addToConversation, conversationWith, followConversation, groupPictureOf, peopleOf, startConversation } from './conversations.js';
import { choosePicture } from './picture.js';
import { avatarOf, nameOf, profilesOf } from './lib/profiles.js';
import { emptyScreen, navbarClass, saveClass } from './lib/screens.js';

const myId = await me();

/** Choosing people: for a new conversation, which with more than one is a group and is asked its name next, or to add to one. */
export async function PeoplePopup(props, context) {
	const { $h, $f7, $f7router, $ref, $onBeforeUnmount } = context;
	const existing = props.topicId && decodeURIComponent(props.topicId);
	const { people } = await peopleOf(context);
	const { profiles } = await profilesOf(context);
	const chosen = $ref([]);
	const conversation = $ref(null);
	const adding = $ref(false);
	const isNaming = $ref(false);
	const picture = $ref(null);
	let name = '';
	let areAdmins = false;
	const { close } = existing ? followConversation(existing, now => (conversation.value = now)) : { close() {} };

	let gone = false;
	$onBeforeUnmount(() => {
		gone = true;
		close();
	});

	const toggle = member =>
		(chosen.value = chosen.value.includes(member) ? chosen.value.filter(one => one !== member) : [...chosen.value, member]);

	const isNewGroup = () => !existing && chosen.value.length > 1;
	const options = () => ({ people: people.value, profiles: profiles.value, access: areAdmins ? 'manage' : 'write' });

	// The button that creates it takes the place of the one touched: a double tap must not reach it.
	const askForItsName = () => {
		isNaming.value = true;
		adding.value = true;
		setTimeout(() => !gone && (adding.value = false), 400);
	};

	const goOn = async () => {
		if (chosen.value.length === 0 || adding.value || (existing && !conversation.value)) return;
		if (isNewGroup() && !isNaming.value) return askForItsName();
		adding.value = true;
		if (existing) {
			await addToConversation(conversation.value, chosen.value, options());
			if (!gone) $f7router.back();
		} else {
			const group = isNewGroup() && { name: name.trim(), picture: picture.value?.blob };
			const already = !group && conversationWith(chosen.value[0]);
			const topicId = already?.topicId ?? (await startConversation(chosen.value, { ...options(), group }));
			if (topicId && !gone) {
				// In place of this popup, so that going back is to the list.
				$f7router.back();
				$f7.once('popupClosed', () => $f7.views.main.router.navigate(`/conversation/${encodeURIComponent(topicId)}/`));
			}
		}
		adding.value = false;
	};

	const adminsToggle = () => $h`
		<li>
			<label class="item-content">
				<div class="item-inner">
					<div class="item-title">
						${translate('make_them_admins')}
						<div class="item-footer">${translate('what_admins_can_do')}</div>
					</div>
					<div class="item-after">
						<span class="toggle"><input type="checkbox" id="are-admins" checked=${areAdmins} @change=${({ target }) => (areAdmins = target.checked)} /><span class="toggle-icon"></span></span>
					</div>
				</div>
			</label>
		</li>`;

	const choosing = () => {
		if (existing && conversation.value && !conversation.value.isIn) {
			return emptyScreen($h, { id: 'not-in', iosIcon: 'person_crop_circle_badge_xmark', mdIcon: 'person_off', text: translate('not_in_conversation') });
		}
		const inIt = new Set(conversation.value?.members.map(({ member }) => member));
		const others = [...people.value.keys()].filter(member => member !== myId && !inIt.has(member));
		if (others.length === 0) {
			return emptyScreen($h, { id: 'nobody', iosIcon: 'person_2', mdIcon: 'group', text: existing
					? translate('nobody_else_to_add')
					: translate('nobody_else_yet') });
		}
		return $h`
			<div class="list list-strong-ios inset-ios list-dividers-ios"><ul id="people">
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
			</ul></div>
			${existing && $h`<div class="list list-strong-ios inset-ios"><ul>${adminsToggle()}</ul></div>`}`;
	};

	const naming = () => $h`
		<div class="block text-align-center margin-bottom-half">
			<label class="group-picture" id="group-picture">
				${groupPictureOf($h, picture.value?.url)}
				<span class="button">${picture.value ? translate('change_photo') : translate('add_photo')}</span>
				<input type="file" accept="image/*" hidden @change=${async ({ target }) => (picture.value = (await choosePicture(target)) ?? picture.value)} />
			</label>
		</div>
		<form class="list margin-top list-strong-ios inset-ios list-dividers-ios" @submit.prevent=${goOn}><ul>
			<li class="item-content item-input"><div class="item-inner">
				<div class="item-title item-label">${translate('group_name')}</div>
				<div class="item-input-wrap"><input type="text" id="group-name" maxlength="60" enterkeyhint="done" placeholder=${translate('optional')} value=${name} @input=${({ target }) => (name = target.value)} /></div>
			</div></li>
			${adminsToggle()}
		</ul></form>
		<div class="block-title">${translate('with_whom_label')}</div>
		<div class="list list-strong-ios inset-ios list-dividers-ios"><ul>
			${chosen.value.map(
				member => $h`<li class="item-content" key=${member}>
					<div class="item-media">${avatarOf($h, profiles.value, member)}</div>
					<div class="item-inner"><div class="item-title">${nameOf(profiles.value, member)}</div></div>
				</li>`,
			)}
		</ul></div>`;

	const titleNow = () => (isNaming.value ? translate('new_group') : existing ? translate('add_people') : translate('with_whom'));
	const actionNow = () => (existing ? translate('add') : isNaming.value ? translate('create') : isNewGroup() ? translate('next') : translate('start'));

	return () => $h`
		<div class="popup" id="people-popup">
			<div class="view"><div class="page">
				<div class=${navbarClass}>
					<div class="navbar-bg"></div>
					<div class="navbar-inner">
						<div class="left">
							${isNaming.value
								? $h`<a href="#" class="link icon-only" id="choose-again" key="choose-again" aria-label=${translate('back')} @click.prevent=${() => (isNaming.value = false)}><i class="icon icon-back"></i></a>`
								: $h`<a href="#" class="link popup-close" key="close" aria-label=${translate('cancel')}>
									<span class="if-not-md">${translate('cancel')}</span>
									<i class="icon material-icons md-only">close</i>
								</a>`}
						</div>
						<div class="title">${titleNow()}</div>
						<div class="right">
							<a href="#" class=${saveClass(chosen.value.length > 0 && !adding.value)} id="people-add" @click.prevent=${goOn}>
								<b>${actionNow()}</b>
							</a>
						</div>
					</div>
				</div>
				<div class="page-content" key=${isNaming.value ? 'naming' : 'choosing'}>${isNaming.value ? naming() : choosing()}</div>
			</div></div>
		</div>`;
}
