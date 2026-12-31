import { language, me, translate } from './__api.js';
import { albumOf, leaveAlbum, redrawWithAlbums } from './albums.js';
import { avatarOf, nameOf, profilesOf } from './lib/profiles.js';
import { confirmDestructive, emptyScreen, navbarClass } from './lib/screens.js';

const myId = await me();

/** Who is in an album, adding someone, and the way out. */
export async function PeoplePage(props, context) {
	const { $h, $f7router, $ref, $theme } = context;
	const topicId = decodeURIComponent(props.topicId);
	const { profiles } = await profilesOf(context);
	const leaving = $ref(false);
	redrawWithAlbums(context);

	const leave = async () => {
		if (leaving.value || !albumOf(topicId)) return;
		leaving.value = true;
		const isOut = await leaveAlbum(albumOf(topicId));
		leaving.value = false;
		// To the first page: the album is behind this one.
		if (isOut) $f7router.back('/', { force: true });
	};

	const askToLeave = () =>
		confirmDestructive({
			title: translate('leave_album_title'),
			text:
				albumOf(topicId).members.length > 1
					? translate('leave_album_text')
					: translate('leave_as_last_one'),
			action: translate('leave'),
			onConfirm: leave,
		});

	const icon = (ios, md) => ($theme.ios ? $h`<i class="icon f7-icons">${ios}</i>` : $h`<i class="icon material-icons">${md}</i>`);
	const nameShown = member => (member === myId ? translate('you') : nameOf(profiles.value, member));
	const meFirst = members =>
		[...members].sort((a, b) => (b === myId) - (a === myId) || nameShown(a).localeCompare(nameShown(b), language));

	const people = ({ members }) => $h`
		<div class="list list-strong inset list-dividers-ios no-chevron"><ul id="members">
			<li key="add">
				<a href=${`/album/${encodeURIComponent(topicId)}/people/add/`} class="item-link item-content" id="add-someone">
					<div class="item-media"><span class="avatar display-inline-flex align-items-center justify-content-center bg-color-primary">${icon('plus', 'person_add')}</span></div>
					<div class="item-inner"><div class="item-title">${translate('add_people')}</div></div>
				</a>
			</li>
			${meFirst(members).map(
				member => $h`<li class="item-content" key=${member}>
					<div class="item-media">${avatarOf($h, profiles.value, member)}</div>
					<div class="item-inner"><div class="item-title">${nameShown(member)}</div></div>
				</li>`,
			)}
		</ul></div>
		<div class="block-footer">${translate('what_people_can_do')}</div>
		<div class="list list-strong inset"><ul>
			<li><a href="#" class=${`list-button color-red ${leaving.value ? 'disabled' : ''}`} id="leave" @click.prevent=${askToLeave}>${translate('leave_album')}</a></li>
		</ul></div>`;

	return () => {
		const album = albumOf(topicId);
		return $h`
		<div class="page" data-name="people">
			<div class=${navbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${translate('who_is_in_it')}</div>
				</div>
			</div>
			<div class="page-content">
				${album ? people(album) : emptyScreen($h, { id: 'not-in', iosIcon: 'lock', mdIcon: 'lock_outline', text: translate('not_in_album') })}
			</div>
		</div>`;
	};
}
