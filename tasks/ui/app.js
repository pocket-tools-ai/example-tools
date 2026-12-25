import { createOperation, manifest, me, offerApp, readOnly, showingRoute, topic } from './__api.js';
import { topicStores } from './lib/logs.js';
import { avatarOf, nameOf, offerToIntroduceMyself, profilesOf, refreshMyProfile } from './lib/profiles.js';

const { name } = await manifest();
document.title = name;

const myId = await me();
const itemsTopic = await topic('items');

// ---- What each type of topic works out from its operations ----

// Operations come after those they name, so an item is always here before
// what is about it, unless it was removed.
function itemsFrom(ops) {
	const byHash = new Map();
	for (const { hash, author, type, payload } of ops) {
		if (type === 'add-item') byHash.set(hash, { hash, author, text: payload.text.trim(), done: false });
		if (type === 'remove-item') byHash.delete(payload.item);
		const item = byHash.get(payload.item);
		if (type === 'edit-item' && item) Object.assign(item, { text: payload.text.trim(), lastEdit: hash });
		if (type === 'check-item' && item) Object.assign(item, { done: payload.done, lastCheck: hash });
	}
	return [...byHash.values()].sort((a, b) => a.done - b.done);
}

const itemsOf = topicStores('items', { items: itemsFrom });
// Each item's comments are a topic of their own, keyed by the item's hash.
const commentsOf = topicStores('comments', {
	comments: ops => ops.filter(op => op.type === 'add-comment'),
});

// ---- Writing ----

const toast = text => app.toast.show({ text, closeTimeout: 2500 });

// The screen changes when the operation comes back through the log, not here.
async function write(topicId, opType, payload) {
	try {
		await createOperation(topicId, opType, payload);
		return true;
	} catch (error) {
		console.warn(error);
		// Only looking, the app was offered instead.
		if (!readOnly) toast('No s’ha pogut desar');
		return false;
	}
}

// ---- Dialogs ----

// Framework7's dialogs take markup, unlike `$h`: what people typed is escaped
// before it goes in one.
const escaped = text => text.replace(/[&<>"]/g, character => `&#${character.charCodeAt()};`);

// A confirmation names what it does, in red where it cannot be undone.
const confirmDestructive = ({ title, text, action, onConfirm }) =>
	app.dialog
		.create({ title, text, buttons: [{ text: 'Cancel·la' }, { text: action, color: 'red', onClick: onConfirm }] })
		.open();

const askToRemove = (item, onRemoved = () => {}) =>
	confirmDestructive({
		title: 'Esborrar-ho?',
		text: `Ningú més veurà «${escaped(item.text)}».`,
		action: 'Esborra',
		onConfirm: async () => {
			if (await write(itemsTopic, 'remove-item', { item: item.hash })) onRemoved();
		},
	});

// ---- Bars ----

// Material's top app bar is the page's own ground until the page scrolls
// under it; iOS's bar is always there.
const navbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar');
const detailNavbarClass = 'navbar navbar-transparent detail-navbar';
// The first page of an iOS app has a large title that shrinks as it scrolls.
const firstNavbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar navbar-large');

// ---- The list ----

async function CommentCount(props, context) {
	const { comments } = await commentsOf(context, props.item);
	return ({ $h }) => $h`<span>${comments.value.length > 0 && $h`<span class="badge">${comments.value.length}</span>`}</span>`;
}

async function List(props, context) {
	const { $h, $theme } = context;
	const { items } = await itemsOf(context);
	const { profiles } = await profilesOf(context);

	const check = async (item, { target }) => {
		const after = item.lastCheck && { after: item.lastCheck };
		await write(itemsTopic, 'check-item', { item: item.hash, done: target.checked, ...after });
		// Refused or overtaken, the redraw sees no change and leaves the box.
		target.checked = items.value.find(({ hash }) => hash === item.hash)?.done ?? false;
	};

	const row = item => $h`
		<div class="item-content">
			<label class="item-checkbox item-checkbox-icon-start item-media">
				<input type="checkbox" checked=${item.done} @change=${event => check(item, event)} />
				<i class="icon icon-checkbox"></i>
			</label>
			<a href=${`/item/${item.hash}/`} class="item-inner open-item">
				<div class="item-title">
					${item.text}
					<div class="item-footer">Afegit per ${nameOf(profiles.value, item.author)}</div>
				</div>
				<div class="item-after"><${CommentCount} item=${item.hash} /></div>
			</a>
		</div>`;

	// Only the author's rows have the swipeout: the rules refuse anyone else.
	// Android does not uncover buttons with a swipe.
	// The item's own page offers the same, for who does not know to swipe.
	const listItem = item =>
		$theme.ios && item.author === myId
			? $h`
				<li class="swipeout" key=${item.hash}>
					<div class="swipeout-content">${row(item)}</div>
					<div class="swipeout-actions-right">
						<a href="#" class="swipeout-close color-red" @click.prevent=${() => askToRemove(item)}>Esborra</a>
					</div>
				</li>`
			: $h`<li key=${item.hash}>${row(item)}</li>`;

	return () => {
		return $h`
		<div class="page" data-name="list">
			<div class=${firstNavbarClass($theme)}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && !readOnly && $h`<div class="right"><a href="/item/new/" class="link icon-only" id="add-button" aria-label="Afegeix"><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>

			<!-- Material adds with a floating button; iOS, from its navigation bar. -->
			${$theme.md &&
			!readOnly &&
			$h`<div class="fab fab-right-bottom">
				<a href="/item/new/" id="add-button" aria-label="Afegeix"><i class="icon material-icons">add</i></a>
			</div>`}

			<div class="page-content">
				${items.value.length > 0
					? $h`<div class="list list-strong inset list-dividers-ios"><ul id="items">${items.value.map(listItem)}</ul></div>`
					: $h`<div class="empty display-flex flex-direction-column align-items-center justify-content-center text-align-center" id="empty">${$theme.ios ? $h`<i class="icon f7-icons">checkmark_circle</i>` : $h`<i class="icon material-icons">task_alt</i>`}${readOnly ? 'La llista és buida.' : 'La llista és buida. Toca + per afegir-hi alguna cosa.'}</div>`}
			</div>
		</div>`;
	};
}

// ---- Adding: a form with its own address ----

async function NewItem(props, context) {
	const { $h, $f7router, $on, $ref, $theme, $onBeforeUnmount } = context;
	const text = $ref('');
	const saving = $ref(false);
	const canSave = () => text.value.trim().length > 0 && !saving.value;

	// Once: cancelling while it is being saved asks for both, and the second
	// would close the page behind.
	let left = false;
	const leave = () => {
		if (!left) $f7router.back();
		left = true;
	};
	$onBeforeUnmount(() => (left = true));

	const save = async () => {
		if (!canSave()) return;
		saving.value = true;
		await offerToIntroduceMyself();
		const saved = await write(itemsTopic, 'add-item', { text: text.value.trim() });
		saving.value = false;
		if (saved) leave();
	};

	const cancel = () => {
		if (!text.value.trim()) return leave();
		confirmDestructive({
			title: 'Descartar la tasca?',
			text: 'El que has escrit es perdrà.',
			action: 'Descarta',
			onConfirm: leave,
		});
	};

	const focus = () => document.getElementById('item-text')?.focus();
	$on('popupOpened', focus);
	$on('sheetOpened', focus);

	// Touching outside the sheet leaves it, as Android does, but asks first if
	// something was typed.
	const touchedOutside = ({ target }) => target.classList.contains('sheet-backdrop') && cancel();
	document.addEventListener('click', touchedOutside);
	$onBeforeUnmount(() => document.removeEventListener('click', touchedOutside));

	const input = () => $h`
		<input id="item-text" type="text" maxlength="200" placeholder=${$theme.md ? 'Tasca nova' : 'Pomes'} aria-label="Què"
			@input=${event => (text.value = event.target.value)} />`;

	// One line is little for a whole screen: on Android it is a sheet over the
	// keyboard.
	const sheet = () => $h`
		<div class="sheet-modal" id="item-form" style="height: auto" data-close-by-backdrop-click="false" data-close-by-outside-click="false">
			<div class="sheet-modal-inner">
				<form class="list margin-vertical" @submit.prevent=${save}>
					<ul><li class="item-content item-input"><div class="item-inner"><div class="item-input-wrap">${input()}</div></div></li></ul>
				</form>
				<div class="sheet-buttons display-flex justify-content-flex-end padding-horizontal">
					<a href="#" class="button" id="item-cancel" @click.prevent=${cancel}>Cancel·la</a>
					<a href="#" class=${`button ${canSave() ? '' : 'disabled'}`} id="item-save" @click.prevent=${save}>Desa</a>
				</div>
			</div>
		</div>`;

	const popup = () => $h`
		<div class="popup" id="item-form">
			<div class="view"><div class="page">
				<div class="navbar">
					<div class="navbar-bg"></div>
					<div class="navbar-inner">
						<div class="left"><a href="#" class="link" id="item-cancel" @click.prevent=${cancel}>Cancel·la</a></div>
						<div class="title">Afegeix</div>
						<div class="right"><a href="#" class=${`link ${canSave() ? '' : 'disabled'}`} id="item-save" @click.prevent=${save}><b>Desa</b></a></div>
					</div>
				</div>
				<div class="page-content">
					<form class="list list-strong inset" @submit.prevent=${save}>
						<ul><li class="item-content item-input"><div class="item-inner">
							<div class="item-title item-label">Què</div>
							<div class="item-input-wrap">${input()}</div>
						</div></li></ul>
					</form>
				</div>
			</div></div>
		</div>`;

	return $theme.md ? sheet : popup;
}

// ---- One item and its comments: a page of its own ----

async function Item(props, context) {
	const { $h, $f7, $f7router, $el, $on, $ref, $theme, $onMounted, $onUpdated } = context;
	const { items } = await itemsOf(context);
	const { profiles } = await profilesOf(context);
	const { comments, topicId } = await commentsOf(context, props.item);
	const sending = $ref(false);

	const send = async () => {
		const input = $el.value[0].querySelector('#comment-text');
		const text = input.value.trim();
		if (!text || sending.value) return;
		sending.value = true;
		await offerToIntroduceMyself();
		if (await write(topicId, 'add-comment', { text })) $f7.messagebar.clear($el.value.find('.messagebar')[0]);
		sending.value = false;
	};

	const sendOnEnter = event => {
		// Shift makes a new line, and while a word is being composed Enter ends it.
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		event.preventDefault();
		send();
	};

	// Touching the name is enough to change it, and leaving it saves it. The field
	// is filled here and not as it is drawn, so that no redraw writes over what is
	// being typed.
	const itemNow = () => items.value.find(({ hash }) => hash === props.item);
	const nameField = () => $el.value?.[0]?.querySelector('#item-name');
	let isNameUnsaved = false;
	let nameBeingSaved = null;

	const showName = () => {
		const field = nameField();
		if (!field || !itemNow()) return;
		if (!isNameUnsaved && field.value !== itemNow().text) field.value = itemNow().text;
		$f7.input.resizeTextarea(field);
	};
	$onMounted(showName);
	$onUpdated(showName);

	const typedName = () => (isNameUnsaved = true);
	const saveName = async () => {
		const field = nameField();
		const item = itemNow();
		if (!field || !item || !isNameUnsaved) return;
		// Pasted, it may come in several lines.
		const textOf = ({ value }) => value.trim().replace(/\s+/g, ' ');
		const text = textOf(field);
		if (text === nameBeingSaved) return;
		if (!text || text === item.text) {
			isNameUnsaved = false;
			return showName();
		}
		nameBeingSaved = text;
		// Naming the one it follows keeps it after that, whatever the clocks say.
		const after = item.lastEdit && { after: item.lastEdit };
		const saved = await write(itemsTopic, 'edit-item', { item: item.hash, text, ...after });
		nameBeingSaved = null;
		if (saved && textOf(field) === text) {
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

	const remove = item => askToRemove(item, () => $f7router.back());

	return () => {
		const item = items.value.find(({ hash }) => hash === props.item);
		return $h`
		<div class="page" data-name="item">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left">
						<a href="#" class="link back" aria-label="Enrere"><i class="icon icon-back"></i></a>
					</div>
					<div class="title">${item?.text}</div>
					${item?.author === myId &&
					$h`<div class="right">
						<a href="#" class="link icon-only" id="item-remove" aria-label="Esborra" @click.prevent=${() => remove(item)}>
							<i class="icon f7-icons if-not-md">trash</i>
							<i class="icon material-icons md-only">delete</i>
						</a>
					</div>`}
				</div>
			</div>
			${item &&
			$h`<div class="toolbar messagebar messagebar-init">
				<div class="toolbar-inner">
					<div class="messagebar-area">
						<textarea class="resizable" id="comment-text" maxlength="500" enterkeyhint="send" @keydown=${sendOnEnter} placeholder="Comentari"></textarea>
					</div>
					<div class="toolbar-pane">
						<a href="#" class=${sending.value ? 'link icon-only disabled' : 'link icon-only'} id="comment-send" aria-label="Envia" @click.prevent=${send}>
							<i class="icon f7-icons if-not-md">arrow_up</i>
							<i class="icon material-icons md-only">send</i>
						</a>
					</div>
				</div>
			</div>`}
			<div class="page-content">
				${item
					? $h`<div class="block-title block-title-large detail-title input" id="item-title">
							${readOnly
								? item.text
								: $h`<textarea class="resizable" id="item-name" rows="1" maxlength="200" enterkeyhint="done" aria-label="Nom de la tasca"
									@input=${typedName} @keydown=${saveNameOnEnter} @blur=${saveName}></textarea>`}
						</div>`
					: $h`<div class="block text-align-center" id="removed">Això ja no hi és: algú ho ha esborrat.</div>`}
				${comments.value.length > 0 &&
				$h`<div class="block-title">Comentaris</div>
				<div class="list list-strong inset list-dividers-ios">
					<ul id="comments">
						${comments.value.map(
							comment => $h`
								<li key=${comment.hash}>
									<div class="item-content">
										<div class="item-media">${avatarOf($h, profiles.value, comment.author)}</div>
										<div class="item-inner"><div class="item-title">
											<div class="typed">${comment.payload.text}</div>
											<div class="item-footer">${nameOf(profiles.value, comment.author)}</div>
										</div></div>
									</div>
								</li>`,
						)}
					</ul>
				</div>`}
				${item && comments.value.length === 0 && $h`<div class="empty display-flex flex-direction-column align-items-center justify-content-center text-align-center" id="no-comments">${$theme.ios ? $h`<i class="icon f7-icons">bubble_left</i>` : $h`<i class="icon material-icons">chat_bubble_outline</i>`}Encara no hi ha cap comentari.</div>`}
			</div>
		</div>`;
	};
}

// Framework7 measures how far a page scrolls only as it opens, when it may still
// be empty, and then iOS's large title never shrinks: without it, it does.
document.addEventListener('scroll', ({ target }) => delete target.f7ScrollableDistance, true);

// The look chosen in the app, which it puts in the tool's address.
const theme = new URLSearchParams(location.search).get('theme') ?? (Framework7.device.ios ? 'ios' : 'md');
const newItemForm = { [theme === 'md' ? 'sheet' : 'popup']: { component: NewItem } };

const app = new Framework7({
	el: '#app',
	theme,
	darkMode: 'auto',
	// Framework7's own buttons, which only the prompt for a name shows here.
	dialog: { buttonOk: 'Desa', buttonCancel: 'Cancel·la' },
	routes: [
		{ path: '/', component: List },
		{ path: '/item/new/', ...newItemForm },
		{ path: '/item/:item/', component: Item },
	],
});

// The first screen is in: the loading screen goes.
app.once('pageInit', () => document.getElementById('loading')?.remove());

refreshMyProfile();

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
