import { me, offerApp, readOnly, translate } from './__api.js';
import { boardOf, boardTopic, cardsIn, findCard, moveCard, placeIn, removeColumn, withCardAt } from './board.js';
import { carryCards } from './carrying.js';
import { isPast, shownDay } from './days.js';
import { editInPlace } from './edited-in-place.js';
import { avatarOf, nameOf, offerToIntroduceMyself, profilesOf } from './lib/profiles.js';
import { emptyScreen, escaped, firstNavbarClass, write } from './lib/screens.js';
import { openMenu } from './menu.js';
import { oneLineForm } from './one-line-form.js';

const myId = await me();

export async function Board({ name }, context) {
	const { $h, $el, $f7, $f7router, $ref, $theme, $onMounted, $onUpdated, $onBeforeUnmount } = context;
	const { columns } = await boardOf(context);
	const { profiles } = await profilesOf(context);

	// ---- Carrying a card ----

	const carried = $ref(null); // { card, column, before }, where it would go if let go
	const dropped = $ref(null); // { card, place }, until it comes back through the topic

	const shownColumns = () => {
		if (!dropped.value) return columns.value;
		const card = findCard(columns.value, dropped.value.card.hash);
		const isOnItsWay = card && card.lastMove === dropped.value.card.lastMove;
		return isOnItsWay ? withCardAt(columns.value, card, dropped.value.place) : columns.value;
	};

	const isCarriedStillThere = () => findCard(columns.value, carried.value.card) !== undefined;
	const isWhereItWas = ({ card, column, before }) => {
		const cards = cardsIn(shownColumns(), column);
		const index = cards.findIndex(({ hash }) => hash === card);
		return index !== -1 && cards[index + 1]?.hash === before;
	};

	const drop = async () => {
		const { card: hash, column, before } = carried.value;
		const stays = isWhereItWas(carried.value);
		carried.value = null;
		if (stays) return;
		const card = findCard(columns.value, hash);
		const move = { card, place: placeIn(shownColumns(), column, { before, moving: hash }) };
		dropped.value = move;
		if (!(await moveCard(card, move.place)) && dropped.value === move) dropped.value = null;
	};

	let carrying;
	$onMounted(() => {
		carrying = carryCards($el.value[0].querySelector('#columns'), {
			onCarried: (card, { column, before }) => {
				const { value } = carried;
				if (value?.card !== card || value.column !== column || value.before !== before) carried.value = { card, column, before };
			},
			onDropped: drop,
			onPutBack: () => (carried.value = null),
		});
	});
	$onUpdated(() => {
		// Someone has removed it meanwhile.
		if (carried.value && !isCarriedStillThere()) carrying.putBack();
	});
	$onBeforeUnmount(() => carrying?.stop());

	// ---- Columns ----

	const { rememberTyped, saveOnChange, leaveOnEnter } = editInPlace(context, {
		savedText: id => columns.value.find(column => column.id === id)?.name,
		save: (id, text) => {
			const { lastEdit } = columns.value.find(column => column.id === id);
			return write(boardTopic, 'edit-column', { column: id, name: text, ...(lastEdit && { after: lastEdit }) });
		},
	});

	const askToRemove = column => {
		const others = columns.value.filter(({ id }) => id !== column.id);
		const options = others.map(({ id, name }) => `<option value="${id}">${escaped(name)}</option>`).join('');
		const dialog = $f7.dialog.create({
			title: translate('remove_column_title', { name: escaped(column.name) }),
			...(column.cards.length > 0 && {
				text: translate('its_cards_go_to'),
				content: `<div class="dialog-input-field input input-dropdown margin-top"><select class="dialog-input" aria-label="${translate('column')}">${options}</select></div>`,
			}),
			buttons: [
				{ text: translate('cancel') },
				{
					text: translate('remove'),
					color: 'red',
					onClick: () => {
						const chosen = dialog.el.querySelector('select')?.value;
						const other = columns.value.find(({ id }) => id === chosen) ?? columns.value.find(({ id }) => id !== column.id);
						if (other) removeColumn(columns.value.find(({ id }) => id === column.id) ?? column, other);
					},
				},
			],
		});
		dialog.open();
	};

	const addCardTo = column => $f7router.navigate(`/card/new/${column.id}/`);

	const openColumnMenu = ({ target }, column) => {
		if (readOnly) return offerApp();
		openMenu(target.closest('a'), escaped(column.name), [
			{ text: translate('add_card'), icons: ['plus', 'add'], onClick: () => addCardTo(column) },
			...(columns.value.length > 1 ? [{ text: translate('remove_column'), color: 'red', icons: ['trash', 'delete'], onClick: () => askToRemove(column) }] : []),
		]);
	};

	const addCardToColumnInView = () => {
		const board = $el.value[0].querySelector('#columns');
		const distanceFromStart = ({ id }) => Math.abs(board.querySelector(`[data-column="${id}"]`).offsetLeft - board.scrollLeft);
		addCardTo(columns.value.reduce((nearest, column) => (distanceFromStart(column) < distanceFromStart(nearest) ? column : nearest)));
	};

	// ---- What it draws ----

	const icon = (ios, md) => ($theme.ios ? $h`<i class="icon f7-icons">${ios}</i>` : $h`<i class="icon material-icons">${md}</i>`);

	const dueDay = ({ due, done }) => $h`
		<span class=${!done && isPast(due) ? 'text-color-red' : ''}>${icon('calendar', 'event')}${shownDay(due)}</span>`;

	const cardLink = card => $h`
		<a href=${`/card/${card.hash}/`} class=${`card card-outline-md ${carried.value?.card === card.hash ? 'display-none' : ''}`} key=${card.hash} data-card=${card.hash} draggable="false">
			<div class="card-content card-content-padding">
				${card.title}
				${(card.done || card.due || card.notes || card.person) &&
				$h`<div class="card-details display-flex align-items-center margin-top-half">
					${card.done && $h`<span class="text-color-primary">${icon('checkmark_circle_fill', 'check_circle')}${translate('is_done_label')}</span>`}
					${card.due && dueDay(card)}
					${card.notes && $h`<span role="img" aria-label=${translate('has_notes')}>${icon('text_alignleft', 'notes')}</span>`}
					${card.person && $h`<span class="card-person" role="img" aria-label=${card.person === myId ? translate('you_do_it') : translate('someone_does_it', { name: nameOf(profiles.value, card.person) })}>${avatarOf($h, profiles.value, card.person)}</span>`}
				</div>`}
			</div>
		</a>`;

	const whyEmpty = () => {
		if (readOnly) return translate('no_cards');
		if (columns.value.every(({ cards }) => cards.length === 0)) return translate('add_first_card');
		return translate('carry_card_here');
	};

	const cardsOf = ({ id, cards }) => {
		const landing = carried.value?.column === id && isCarriedStillThere() && $h`<div class="landing" key="landing"></div>`;
		if (cards.length === 0 && !landing) return emptyScreen($h, { id: `empty-${id}`, iosIcon: 'rectangle_on_rectangle', mdIcon: 'view_agenda', text: whyEmpty() });
		const links = cards.map(cardLink);
		if (landing) {
			const index = cards.findIndex(({ hash }) => hash === carried.value.before);
			links.splice(index === -1 ? links.length : index, 0, landing);
		}
		return links;
	};

	const columnSection = column => $h`
		<section class="column display-flex flex-direction-column" key=${column.id} data-column=${column.id}>
			<div class="column-title display-flex align-items-center">
				<div class="block-title block-title-medium detail-title no-margin no-padding">
					${readOnly
						? column.name
						: $h`<textarea class="resizable" name=${column.id} rows="1" maxlength="40" required enterkeyhint="done" aria-label=${translate('column_name')}
							@input=${rememberTyped} @keydown=${leaveOnEnter} @change=${saveOnChange}></textarea>`}
				</div>
				<span class="badge">${column.cards.length}</span>
				<a href="#" class="link icon-only" aria-label=${translate('column_options', { name: column.name })} @click.prevent=${event => openColumnMenu(event, column)}>${icon('ellipsis', 'more_vert')}</a>
			</div>
			<div class="column-cards" data-cards>${cardsOf(column)}</div>
		</section>`;

	return () => $h`
		<div class="page" data-name="board">
			<div class=${firstNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && $h`<div class="right"><a href="#" class="link icon-only" id="add-button" aria-label=${translate('add_card')} @click.prevent=${addCardToColumnInView}><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			$h`<div class="fab fab-right-bottom">
				<a href="#" id="add-button" aria-label=${translate('add_card')} @click.prevent=${addCardToColumnInView}><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content board-content">
				<div class="columns display-flex padding-horizontal" id="columns">
					${shownColumns().map(columnSection)}
					${!readOnly && $h`<div class="column" key="add-column"><a href="/column/new/" class="button button-large button-round button-tonal" id="add-column">${translate('add_column')}</a></div>`}
				</div>
			</div>
		</div>`;
}

export async function NewCard(props, context) {
	const { columns } = await boardOf(context);
	const column = () => columns.value.find(({ id }) => id === props.column) ?? columns.value[0];
	return oneLineForm(context, {
		id: 'new-card',
		title: translate('new_card'),
		example: translate('example_card'),
		label: () => `A «${column().name}»`,
		maxlength: 200,
		save: async title => {
			await offerToIntroduceMyself();
			return write(boardTopic, 'add-card', { title, ...placeIn(columns.value, column().id) });
		},
	});
}

export const NewColumn = (props, context) =>
	oneLineForm(context, {
		id: 'new-column',
		title: translate('new_column'),
		label: () => translate('name'),
		example: translate('example_column'),
		maxlength: 40,
		save: text => write(boardTopic, 'add-column', { name: text }),
	});
