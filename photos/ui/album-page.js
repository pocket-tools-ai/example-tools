import { me, translate } from './__api.js';
import { albumOf, redrawWithAlbums } from './albums.js';
import { dayOf, shownDay, shownMoment } from './days.js';
import { editableName } from './editable-name.js';
import { nameOf, profilesOf } from './lib/profiles.js';
import { detailNavbarClass, emptyScreen, write } from './lib/screens.js';
import { openPhoto } from './photo-viewer.js';
import { thumbnailOf } from './pictures.js';
import { addPhotos, uploadTo } from './uploads.js';

const myId = await me();

/** The photos of each day, the newest first, as they come. */
function byDay(photos) {
	const days = new Set(photos.map(({ taken }) => dayOf(taken)));
	return [...days].map(day => photos.filter(({ taken }) => dayOf(taken) === day));
}

export async function AlbumPage(props, context) {
	const { $h, $el, $theme } = context;
	const topicId = decodeURIComponent(props.topicId);
	const { profiles } = await profilesOf(context);
	redrawWithAlbums(context);

	const { rememberTyped, saveTyped, saveOnEnter } = editableName(context, {
		field: '#album-name',
		nameNow: () => albumOf(topicId)?.name,
		// Naming the one it follows keeps it after that, whatever the clocks say.
		saveName: name => write(topicId, 'name-album', { name, after: albumOf(topicId).lastNaming }),
	});

	const choosePhotos = () => $el.value[0].querySelector('#photos-input').click();
	const takePhoto = () => $el.value[0].querySelector('#camera-input').click();
	const addChosen = ({ target }) => {
		const files = [...target.files];
		// Choosing the same ones again is a change too.
		target.value = '';
		addPhotos(topicId, files);
	};

	const whoseAndWhen = ({ author, taken }) => `${author === myId ? translate('you') : nameOf(profiles.value, author)}, ${shownMoment(taken)}`;

	const photoTile = (photo, photos) => $h`
		<a href="#" class="photo" key=${photo.hash} aria-label=${whoseAndWhen(photo)} @click.prevent=${() => openPhoto(topicId, photos, photos.indexOf(photo), profiles.value)}>
			${thumbnailOf($h, photo.thumbnail)}
		</a>`;

	const progress = ({ files, done }) => $h`
		<div class="block" id="uploading" key="uploading" role="status">
			<div class="display-flex justify-content-space-between margin-bottom-half">
				<span>${translate('adding_photos')}</span>
				<span>${translate('how_far', { number: done + 1, count: files.length })}</span>
			</div>
			<div class="progressbar"><span style=${{ transform: `translate3d(${(100 * done) / files.length - 100}%, 0, 0)` }}></span></div>
			<div class="margin-top-half secondary-text">${translate('keep_it_open')}</div>
		</div>`;

	// An iPhone asks by itself whether to take a photo or choose some; Android has to be told.
	const addWithFab = () => $h`
		<div class="fab-backdrop" key="fab-backdrop"></div>
		<div class="fab fab-right-bottom" key="fab">
			<a href="#" id="add-photos" aria-label=${translate('add_photos')}><i class="icon material-icons">add</i><i class="icon material-icons">close</i></a>
			<div class="fab-buttons fab-buttons-top">
				<a href="#" class="fab-label-button fab-close" id="choose-photos" @click.prevent=${choosePhotos}><i class="icon material-icons">photo_library</i><span class="fab-label">${translate('choose_photos')}</span></a>
				<a href="#" class="fab-label-button fab-close" id="take-photo" @click.prevent=${takePhoto}><i class="icon material-icons">photo_camera</i><span class="fab-label">${translate('take_photo')}</span></a>
			</div>
		</div>`;

	const contents = album => $h`
		<div class="block-title block-title-large detail-title input" key="name">
			<textarea class="resizable" id="album-name" rows="1" maxlength="60" enterkeyhint="done" aria-label=${translate('album_name')}
				@input=${rememberTyped} @keydown=${saveOnEnter} @blur=${saveTyped}></textarea>
		</div>
		${uploadTo(topicId) && progress(uploadTo(topicId))}
		${byDay(album.photos).map(
			photos => $h`
				<div key=${dayOf(photos[0].taken)}>
					<div class="block-title">${shownDay(photos[0].taken)}</div>
					<div class="grid grid-cols-3 grid-gap photos">${photos.map(photo => photoTile(photo, album.photos))}</div>
				</div>`,
		)}
		${album.photos.length === 0 &&
		!uploadTo(topicId) &&
		emptyScreen($h, { id: 'no-photos', iosIcon: 'photo_on_rectangle', mdIcon: 'add_photo_alternate', text: translate('no_photos_yet') })}`;

	return () => {
		const album = albumOf(topicId);
		return $h`
		<div class="page" data-name="album">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${album?.name}</div>
					${album &&
					$h`<div class="right">
						<a href=${`/album/${encodeURIComponent(topicId)}/people/`} class="link icon-only" id="open-people" aria-label=${translate('who_is_in_it')}>
							${$theme.ios ? $h`<i class="icon f7-icons">person_2</i>` : $h`<i class="icon material-icons">group</i>`}
						</a>
						${$theme.ios && $h`<a href="#" class="link icon-only" id="add-photos" aria-label=${translate('add_photos')} @click.prevent=${choosePhotos}><i class="icon f7-icons">plus</i></a>`}
					</div>`}
				</div>
			</div>
			${album && $theme.md && addWithFab()}
			<div class="page-content">
				<input type="file" id="photos-input" accept="image/*" multiple hidden @change=${addChosen} />
				<input type="file" id="camera-input" accept="image/*" capture="environment" hidden @change=${addChosen} />
				${album ? contents(album) : emptyScreen($h, { id: 'not-in', iosIcon: 'lock', mdIcon: 'lock_outline', text: translate('not_in_album') })}
			</div>
		</div>`;
	};
}
