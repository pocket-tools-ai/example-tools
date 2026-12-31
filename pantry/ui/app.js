import { callAll, callOne, manifest, offerApp, readOnly, translate } from './__api.js';
import { bringIn } from './bring-in.js';
import { expiryText, isPast, isSoonOrPast } from './days.js';
import { changeOf, itemsOf, itemsTopic } from './items.js';
import {
	confirmDestructive,
	confirmDiscard,
	detailNavbarClass,
	emptyScreen,
	escaped,
	firstNavbarClass,
	leaveIfStillHere,
	navbarClass,
	saveClass,
	startApp,
	toast,
	write,
} from './lib/screens.js';
import { UNIT_NAMES, quantityFrom, quantityText, stepOf, unitText } from './quantities.js';
import { changeQuantity, quantityShown, redrawWithTaps } from './quantity-taps.js';

const { name } = await manifest();
document.title = name;

// ---- What a screen shows of an item ----

// Framework7's stepper without its own code, which would keep a number of its
// own: here others change it too.
function stepper($h, item, value) {
	const step = stepOf(item.unit);
	const isNothingLeft = quantityShown(item) === 0;
	return $h`
		<div class="stepper stepper-large">
			<button type="button" class=${`stepper-button-minus ${isNothingLeft ? 'disabled' : ''}`} aria-label=${translate('take_one', { name: item.name })} disabled=${isNothingLeft} @click=${() => changeQuantity(item, -step)}></button>
			${value}
			<button type="button" class="stepper-button-plus" aria-label=${translate('add_one', { name: item.name })} @click=${() => changeQuantity(item, step)}></button>
		</div>`;
}

const unitOptions = $h => Object.entries(UNIT_NAMES).map(([unit, name]) => $h`<option value=${unit}>${name}</option>`);

function expiryMark($h, $theme, day) {
	if (!isSoonOrPast(day)) return expiryText(day);
	const color = isPast(day) ? 'text-color-red' : 'text-color-orange';
	return $h`
		<span class="expires-soon">
			${$theme.ios ? $h`<i class=${`icon f7-icons ${color}`}>exclamationmark_circle_fill</i>` : $h`<i class=${`icon material-icons ${color}`}>error</i>`}${expiryText(day)}
		</span>`;
}

// ---- What there is at home ----

const withoutAccents = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

async function Pantry(props, context) {
	const { $h, $ref, $theme } = context;
	const { items } = await itemsOf(context);
	redrawWithTaps(context);
	const searched = $ref('');

	// What has been put on a list is not offered again until it changes.
	const addedToList = $ref(new Set());
	const isAdding = $ref(false);
	const addToShoppingList = async ranOut => {
		if (readOnly) return offerApp();
		if (isAdding.value) return;
		isAdding.value = true;
		// As many as the other tool takes at once.
		const adding = ranOut.slice(0, 50);
		try {
			await callOne('add-tasks', { titles: adding.map(item => item.name) });
			addedToList.value = new Set([...addedToList.value, ...adding.map(item => item.lastChange)]);
			toast(translate('added_to_list'));
		} catch (error) {
			console.warn(error);
			toast(translate('no_list_took_it'));
		}
		isAdding.value = false;
	};

	const row = item => $h`
		<li key=${item.hash}>
			<div class="item-content">
				<div class="item-inner">
					<a href=${`/item/${item.hash}/`} class="item-title open-item">
						${item.name}
						${item.expires && item.quantity > 0 && $h`<div class="item-footer">${expiryMark($h, $theme, item.expires)}</div>`}
					</a>
					<div class="item-after">
						${stepper($h, item, $h`<div class="stepper-value">${quantityText(quantityShown(item))} ${unitText(item.unit, quantityShown(item))}</div>`)}
					</div>
				</div>
			</div>
		</li>`;

	const section = (id, title, ofSection, action) =>
		ofSection.length > 0 &&
		$h`<div key=${id}>
			<div class="block-title">${title}</div>
			<div class="list list-strong inset list-dividers-ios"><ul id=${id}>${ofSection.map(row)}${action}</ul></div>
		</div>`;

	const shoppingListButton = ranOut => {
		const notAdded = ranOut.filter(item => !addedToList.value.has(item.lastChange));
		return $h`
			<li key="add-to-list">
				<a href="#" class=${`list-button ${notAdded.length === 0 || isAdding.value ? 'disabled' : ''}`} id="add-to-list" @click.prevent=${() => addToShoppingList(notAdded)}>
					${notAdded.length > 0 ? translate('add_to_shopping_list') : translate('already_on_shopping_list')}
				</a>
			</li>`;
	};

	const sections = () => {
		const found = items.value.filter(item => withoutAccents(item.name).includes(withoutAccents(searched.value)));
		if (found.length === 0) return emptyScreen($h, { id: 'not-found', iosIcon: 'search', mdIcon: 'search_off', text: translate('nothing_found', { text: searched.value }) });
		const inStock = found.filter(item => item.quantity > 0);
		const isExpiring = item => item.expires && isSoonOrPast(item.expires);
		const ranOut = found.filter(item => item.quantity === 0);
		return [
			section('expiring', translate('expires_soon'), inStock.filter(isExpiring).sort((a, b) => a.expires.localeCompare(b.expires))),
			section('in-stock', translate('at_home'), inStock.filter(item => !isExpiring(item))),
			section('ran-out', translate('ran_out'), ranOut, !searched.value && shoppingListButton(ranOut)),
		];
	};

	return () => $h`
		<div class="page" data-name="pantry">
			<div class=${firstNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && $h`<div class="right"><a href="/item/new/" class="link icon-only" id="add-button" aria-label=${translate('add')}><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			$h`<div class="fab fab-right-bottom">
				<a href="/item/new/" id="add-button" aria-label=${translate('add')}><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content">
				${items.value.length > 0 &&
				$h`<form class="searchbar searchbar-init" key="search" data-custom-search="true" data-backdrop="false" @searchbar:search=${({ detail }) => (searched.value = detail.query)}>
					<div class="searchbar-inner">
						<div class="searchbar-input-wrap">
							<input type="search" id="search" placeholder=${translate('search')} aria-label=${translate('search')} />
							<i class="searchbar-icon"></i>
							<span class="input-clear-button"></span>
						</div>
						<span class="searchbar-disable-button">${translate('cancel')}</span>
					</div>
				</form>`}
				${items.value.length > 0
					? sections()
					: emptyScreen($h, { id: 'empty', iosIcon: 'archivebox', mdIcon: 'kitchen', text: readOnly ? translate('empty_to_look_at') : translate('empty') })}
			</div>
		</div>`;
}

// ---- Adding: a popup with its own address ----

const AT_OPENING = { name: '', quantity: '1', unit: 'unitats', expires: '' };

async function NewItem(props, context) {
	const { $h, $f7router, $on, $ref, $onBeforeUnmount } = context;
	const typed = $ref(AT_OPENING);
	const saving = $ref(false);

	const isQuantityWrong = () => !quantityFrom(typed.value.quantity);
	const canSave = () => typed.value.name.trim() && !isQuantityWrong() && !saving.value;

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
		const { name, quantity, unit, expires } = typed.value;
		const saved = await write(itemsTopic, 'add-item', { name: name.trim(), quantity: quantityFrom(quantity), unit, ...(expires && { expires }) });
		saving.value = false;
		if (saved) leave();
	};

	const cancel = () => {
		if (Object.keys(AT_OPENING).every(field => typed.value[field] === AT_OPENING[field])) return leave();
		confirmDiscard(leave);
	};

	$on('popupOpened', () => document.getElementById('new-name')?.focus());

	const rememberTyped = ({ target }) => (typed.value = { ...typed.value, [target.name]: target.validity.valid ? target.value : '' });

	const field = (label, control, problem) => $h`
		<li class=${`item-content item-input ${problem ? 'item-input-with-error-message item-input-invalid' : ''}`}>
			<div class="item-inner">
				<div class="item-title item-label">${label}</div>
				<div class=${`item-input-wrap ${label === translate('unit') ? 'input-dropdown-wrap' : ''}`}>
					${control}
					${problem && $h`<div class="item-input-error-message">${problem}</div>`}
				</div>
			</div>
		</li>`;

	return () => $h`
		<div class="popup" id="new-item">
			<div class="view"><div class="page">
				<div class=${navbarClass}>
					<div class="navbar-bg"></div>
					<div class="navbar-inner">
						<div class="left">
							<a href="#" class="link" id="new-cancel" aria-label=${translate('cancel')} @click.prevent=${cancel}>
								<span class="if-not-md">${translate('cancel')}</span>
								<i class="icon material-icons md-only">close</i>
							</a>
						</div>
						<div class="title">${translate('new_item')}</div>
						<div class="right">
							<a href="#" class=${saveClass(canSave())} id="new-save" @click.prevent=${save}><b>${translate('save')}</b></a>
						</div>
					</div>
				</div>
				<div class="page-content">
					<form class="list list-strong-ios inset-ios list-dividers-ios" @submit.prevent=${save}>
						<ul>
							${field(translate('what'), $h`<input id="new-name" name="name" type="text" maxlength="100" placeholder=${translate('example_item')} @input=${rememberTyped} />`)}
							${field(translate('quantity'), $h`<input id="new-quantity" name="quantity" type="text" inputmode="decimal" maxlength="6" value=${AT_OPENING.quantity} @input=${rememberTyped} />`, isQuantityWrong() && translate('quantity_needed'))}
							${field(translate('unit'), $h`<select id="new-unit" name="unit" @change=${rememberTyped}>${unitOptions($h)}</select>`)}
							${field(translate('expires_optional'), $h`<input id="new-expires" name="expires" type="date" min="2000-01-01" max="2099-12-31" @input=${rememberTyped} />`)}
						</ul>
					</form>
				</div>
			</div></div>
		</div>`;
}

// ---- One item: everything is changed where it is read ----

async function Item(props, context) {
	const { $h, $f7, $el, $on, $ref, $theme, $onMounted, $onUpdated } = context;
	const { items } = await itemsOf(context);
	redrawWithTaps(context);
	const itemNow = () => items.value.find(({ hash }) => hash === props.item);

	// The fields are filled here and not as they are drawn, so that no redraw
	// writes over what is being typed. Each has the name of what it changes.
	const fields = () => [...($el.value?.[0]?.querySelectorAll('[name]') ?? [])];
	const unsavedFields = new Set();
	const beingSaved = new Map();
	const savedText = item => ({
		name: item.name,
		quantity: quantityText(quantityShown(item)),
		unit: item.unit,
		expires: item.expires ?? '',
	});
	const fillFields = () => {
		const item = itemNow();
		if (!item) return;
		for (const field of fields()) {
			const text = savedText(item)[field.name];
			if (!unsavedFields.has(field.name) && field.value !== text) field.value = text;
			if (field.name === 'name') $f7.input.resizeTextarea(field);
		}
	};
	$onMounted(fillFields);
	$onUpdated(fillFields);

	let quantityBeforeTyping = 0;
	const typedIn = ({ target }) => {
		if (target.name === 'quantity' && !unsavedFields.has('quantity')) quantityBeforeTyping = quantityShown(itemNow());
		unsavedFields.add(target.name);
	};
	const stopEditing = field => {
		unsavedFields.delete(field.name);
		fillFields();
	};

	const saveQuantity = (item, field) => {
		const quantity = quantityFrom(field.value);
		if (quantity !== null && quantity !== quantityBeforeTyping) changeQuantity(item, quantity - quantityBeforeTyping);
		stopEditing(field);
	};

	// Pasted, a name may come in several lines.
	const textOf = field => field.value.trim().replace(/\s+/g, ' ');
	const saveField = async field => {
		const item = itemNow();
		if (!item || !unsavedFields.has(field.name)) return;
		if (field.name === 'quantity') return saveQuantity(item, field);
		const text = textOf(field);
		if (text === beingSaved.get(field.name)) return;
		// Without a name, or with half a date, it stays as it was.
		const isWrong = !field.validity.valid || (field.name === 'name' && !text);
		const isAsItWas = text === savedText(item)[field.name] && !beingSaved.has(field.name);
		if (isWrong || isAsItWas) return stopEditing(field);
		beingSaved.set(field.name, text);
		const saved = await write(itemsTopic, 'edit-item', { ...changeOf(item), [field.name]: text || null });
		if (beingSaved.get(field.name) === text) beingSaved.delete(field.name);
		if (!saved || textOf(field) !== text) return;
		// The item may not have it yet: from here on, what comes back fills it.
		unsavedFields.delete(field.name);
		field.value = text;
	};
	const saveOnChange = ({ target }) => saveField(target);
	const leaveOnEnter = event => {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		event.target.blur();
	};
	// Going back may take a field away before it says it has changed.
	$on('pageBeforeOut', () => fields().forEach(saveField));

	const askToRemove = item =>
		confirmDestructive({
			title: translate('remove_title'),
			text: translate('goes_for_everyone', { what: escaped(item.name) }),
			action: translate('remove'),
			onConfirm: async () => {
				if (await write(itemsTopic, 'remove-item', { item: item.hash })) leaveIfStillHere(context);
			},
		});

	// ---- What the person's other tools can make with it ----

	const answer = $ref(null);
	const isAsking = $ref(false);
	const askForRecipes = async ingredient => {
		if (readOnly) return offerApp();
		if (isAsking.value) return;
		isAsking.value = true;
		try {
			const results = await callAll('recipes', { ingredient });
			const recipes = results.flatMap(({ tool, output }) => (output?.recipes ?? []).map(recipe => ({ ...recipe, from: tool.name })));
			answer.value = { ingredient, recipes };
		} catch (error) {
			console.warn(error);
			toast(translate('recipes_not_reached'));
		}
		isAsking.value = false;
	};

	const recipeRow = (recipe, index) => $h`
		<li key=${`recipe-${index}`}>
			<div class="item-content"><div class="item-inner">
				<div class="item-title">
					${recipe.title}
					<div class="item-footer">${recipe.ingredients.map(ingredient => ingredient.name).join(', ')}</div>
				</div>
				<div class="item-after">${recipe.from}</div>
			</div></div>
		</li>`;

	const recipesFor = item => {
		// Of the name it had before, the answer no longer holds.
		if (answer.value?.ingredient !== item.name) {
			return $h`<div class="list list-strong inset" key="ask"><ul>
				<li><a href="#" class=${`list-button ${isAsking.value ? 'disabled' : ''}`} id="ask-for-recipes" @click.prevent=${() => askForRecipes(item.name)}>${translate('what_can_i_make')}</a></li>
			</ul></div>`;
		}
		return $h`<div key="answer">
			<div class="block-title">${translate('what_can_i_make')}</div>
			${answer.value.recipes.length > 0
				? $h`<div class="list list-strong inset list-dividers-ios"><ul id="recipes">${answer.value.recipes.map(recipeRow)}</ul></div>`
				: $h`<div class="block" id="no-recipes">${translate('no_recipes_with', { name: item.name })}</div>`}
		</div>`;
	};

	const details = item => $h`
		<div key="details">
			<div class="block-title block-title-large detail-title input" id="item-title">
				${readOnly
					? item.name
					: $h`<textarea class="resizable" id="item-name" name="name" rows="1" maxlength="100" enterkeyhint="done" aria-label=${translate('item_name')}
						@input=${typedIn} @keydown=${leaveOnEnter} @change=${saveOnChange}></textarea>`}
			</div>
			<div class="list list-strong inset list-dividers-ios"><ul>
				<li><div class="item-content"><div class="item-inner">
					<div class="item-title">${translate('quantity')}</div>
					<div class="item-after">
						${stepper($h, item, $h`<div class="stepper-input-wrap"><input id="item-quantity" name="quantity" type="text" inputmode="decimal" maxlength="6" enterkeyhint="done" aria-label=${translate('quantity')} disabled=${readOnly}
							@input=${typedIn} @keydown=${leaveOnEnter} @change=${saveOnChange} /></div>`)}
					</div>
				</div></div></li>
				<li><div class="item-content"><div class="item-inner">
					<div class="item-title">${translate('unit')}</div>
					<div class="item-after input input-dropdown">
						<select id="item-unit" name="unit" aria-label=${translate('unit')} disabled=${readOnly} @input=${typedIn} @change=${saveOnChange}>${unitOptions($h)}</select>
					</div>
				</div></div></li>
				<li><div class="item-content"><div class="item-inner">
					<div class="item-title">
						${translate('expires')}
						${item.expires && isSoonOrPast(item.expires) && $h`<div class="item-footer" id="item-expiry">${expiryMark($h, $theme, item.expires)}</div>`}
					</div>
					<div class="item-after input">
						<input id="item-expires" name="expires" type="date" min="2000-01-01" max="2099-12-31" aria-label=${translate('when_it_expires')} disabled=${readOnly} @input=${typedIn} @change=${saveOnChange} />
					</div>
				</div></div></li>
			</ul></div>
			${recipesFor(item)}
		</div>`;

	return () => {
		const item = itemNow();
		return $h`
		<div class="page" data-name="item">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${item?.name}</div>
					${item &&
					!readOnly &&
					$h`<div class="right">
						<a href="#" class="link icon-only" id="item-remove" aria-label=${translate('remove')} @click.prevent=${() => askToRemove(item)}>
							<i class="icon f7-icons if-not-md">trash</i>
							<i class="icon material-icons md-only">delete</i>
						</a>
					</div>`}
				</div>
			</div>
			<div class="page-content">
				${item ? details(item) : emptyScreen($h, { id: 'removed', iosIcon: 'trash', mdIcon: 'delete_outline', text: translate('already_gone') })}
			</div>
		</div>`;
	};
}

startApp({
	colors: { primary: '#4d7c0f' },
	routes: [
		{ path: '/', component: Pantry },
		{ path: '/item/new/', popup: { component: NewItem } },
		{ path: '/item/:item/', component: Item },
	],
});

bringIn();
