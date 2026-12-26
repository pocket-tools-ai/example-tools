import { me } from './__api.js';
import { addPeople, albumOf, redrawWithAlbums, startAlbum } from './albums.js';
import { avatarOf, nameOf, profilesOf } from './lib/profiles.js';
import { confirmDiscard, emptyScreen, escaped, navbarClass, saveClass, toast } from './lib/screens.js';
import { bundlesOf } from './people.js';

const myId = await me();

const sayWhoWasLeft = (profiles, left) =>
	left.length > 0 && toast(`No s’ha pogut afegir ${escaped(left.map(member => nameOf(profiles, member)).join(', '))}. ${left.length > 1 ? 'Demana’ls que obrin' : 'Demana-li que obri'} l’eina i torna-ho a provar.`);

/** What both forms share: the people to choose from, who is chosen, and leaving once. */
async function choosingPeople(context) {
	const { $h, $f7router, $ref, $onBeforeUnmount } = context;
	const { bundles } = await bundlesOf(context);
	const { profiles } = await profilesOf(context);
	const chosen = $ref([]);
	const saving = $ref(false);

	// Once: a second time would close the page behind.
	let isGone = false;
	$onBeforeUnmount(() => (isGone = true));
	const leave = () => {
		if (!isGone) $f7router.back();
		isGone = true;
	};

	const toggle = member =>
		(chosen.value = chosen.value.includes(member) ? chosen.value.filter(one => one !== member) : [...chosen.value, member]);

	const row = member => $h`
		<li key=${member}>
			<label class="item-checkbox item-checkbox-icon-start item-content">
				<input type="checkbox" checked=${chosen.value.includes(member)} @change=${() => toggle(member)} />
				<i class="icon icon-checkbox"></i>
				<div class="item-media">${avatarOf($h, profiles.value, member)}</div>
				<div class="item-inner"><div class="item-title">${nameOf(profiles.value, member)}</div></div>
			</label>
		</li>`;

	return {
		bundles,
		profiles,
		chosen,
		saving,
		leave,
		isOpen: () => !isGone,
		peopleBut: members => [...bundles.value.keys()].filter(member => member !== myId && !members.includes(member)),
		peopleList: people => $h`<div class="list list-strong-ios inset-ios list-dividers-ios"><ul id="people">${people.map(row)}</ul></div>`,
	};
}

const popup = ($h, { id, title, action, canSave, save, cancel, content }) => $h`
	<div class="popup" id=${id}>
		<div class="view"><div class="page">
			<div class=${navbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left">
						<a href="#" class="link" id="cancel" aria-label="Cancel·la" @click.prevent=${cancel}>
							<span class="if-not-md">Cancel·la</span>
							<i class="icon material-icons md-only">close</i>
						</a>
					</div>
					<div class="title">${title}</div>
					<div class="right"><a href="#" class=${saveClass(canSave)} id="save" @click.prevent=${save}><b>${action}</b></a></div>
				</div>
			</div>
			<div class="page-content">${content}</div>
		</div></div>
	</div>`;

export async function NewAlbum(props, context) {
	const { $h, $f7, $on, $ref } = context;
	const { bundles, profiles, chosen, saving, leave, isOpen, peopleBut, peopleList } = await choosingPeople(context);
	const name = $ref('');
	const canSave = () => name.value.trim().length > 0 && !saving.value;

	const save = async () => {
		if (!canSave()) return;
		saving.value = true;
		const started = await startAlbum(name.value.trim(), chosen.value, bundles.value);
		saving.value = false;
		if (!started) return;
		sayWhoWasLeft(profiles.value, started.left);
		if (!isOpen()) return;
		// In place of this form, so that going back is to the first page.
		$f7.once('popupClosed', () => $f7.views.main.router.navigate(`/album/${encodeURIComponent(started.topicId)}/`));
		leave();
	};

	// Once it is being created there is nothing to discard.
	const cancel = () => !saving.value && (name.value.trim() || chosen.value.length > 0 ? confirmDiscard(leave) : leave());
	$on('popupOpened', () => document.getElementById('new-album-name')?.focus());

	const form = () => {
		const people = peopleBut([]);
		return $h`
			<form class="list list-strong-ios inset-ios" @submit.prevent=${save}><ul>
				<li class="item-content item-input"><div class="item-inner">
					<div class="item-title item-label">Nom</div>
					<div class="item-input-wrap"><input type="text" id="new-album-name" maxlength="60" placeholder="Vacances" @input=${({ target }) => (name.value = target.value)} /></div>
				</div></li>
			</ul></form>
			<div class="block-title">Amb qui</div>
			${people.length > 0
				? peopleList(people)
				: $h`<div class="block" id="nobody">Encara no hi ha ningú més. Comparteix l’eina amb qui vulguis, i el podràs afegir a l’àlbum quan l’obri.</div>`}`;
	};

	return () => popup($h, { id: 'new-album', title: 'Àlbum nou', action: 'Crea', canSave: canSave(), save, cancel, content: form() });
}

export async function AddPeople(props, context) {
	const { $h } = context;
	const topicId = decodeURIComponent(props.topicId);
	const { bundles, profiles, chosen, saving, leave, peopleBut, peopleList } = await choosingPeople(context);
	redrawWithAlbums(context);
	const canSave = () => chosen.value.length > 0 && !saving.value;

	const save = async () => {
		const album = albumOf(topicId);
		if (!album || !canSave()) return;
		saving.value = true;
		sayWhoWasLeft(profiles.value, await addPeople(album, chosen.value, bundles.value));
		leave();
	};

	const content = () => {
		const people = peopleBut(albumOf(topicId)?.members ?? []);
		return people.length > 0
			? peopleList(people)
			: emptyScreen($h, { id: 'nobody', iosIcon: 'person_2', mdIcon: 'group', text: 'No hi ha ningú més per afegir. Comparteix l’eina amb qui vulguis, i sortirà aquí quan l’obri.' });
	};

	return () => popup($h, { id: 'add-people', title: 'Afegeix gent', action: 'Afegeix', canSave: canSave(), save, cancel: leave, content: content() });
}
