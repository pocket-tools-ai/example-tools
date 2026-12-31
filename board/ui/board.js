import { topic, translate } from './__api.js';
import { topicStores } from './lib/logs.js';
import { write } from './lib/screens.js';

export const boardTopic = await topic('board');

/** Those every board begins with, called so until someone renames them. */
export const START_COLUMNS = [
	{ id: 'todo', name: translate('to_do') },
	{ id: 'doing', name: translate('doing') },
	{ id: 'done', name: translate('done_column') },
];

const byPosition = (a, b) => a.position - b.position || (a.hash < b.hash ? -1 : 1);

// Operations come after those they name, so a card is always here before what
// is about it, unless it was removed.
function columnsFrom(ops) {
	// Nobody writes the first ones, or two people opening an empty board would each make theirs.
	const columns = new Map(START_COLUMNS.map(({ id, name }) => [id, { id, name }]));
	const removedColumns = new Map();
	const cards = new Map();

	const putCard = (card, column, position) => {
		// Someone may put it in a column that another has just removed: it goes where its cards went.
		while (removedColumns.has(column)) {
			const { cardsTo, moveBy } = removedColumns.get(column);
			column = cardsTo;
			position += moveBy;
		}
		const wasTakenFromDone = card.column === 'done' && columns.has('done');
		if (column !== card.column) card.done = column === 'done' || (card.done && !wasTakenFromDone);
		Object.assign(card, { column, position });
	};

	for (const { hash, type, payload } of ops) {
		if (type === 'add-column') columns.set(hash, { id: hash, name: payload.name.trim() });
		if (type === 'edit-column' && columns.has(payload.column)) {
			Object.assign(columns.get(payload.column), { name: payload.name.trim(), lastEdit: hash });
		}
		if (type === 'remove-column' && columns.has(payload.column)) {
			let cardsTo = payload.cardsTo;
			while (removedColumns.has(cardsTo)) cardsTo = removedColumns.get(cardsTo).cardsTo;
			// Two people may each remove one of the last two into the other: the second stays.
			if (cardsTo !== payload.column) {
				columns.delete(payload.column);
				removedColumns.set(payload.column, payload);
				for (const card of cards.values()) if (card.column === payload.column) putCard(card, card.column, card.position);
			}
		}

		if (type === 'add-card') {
			const card = { hash, title: payload.title.trim(), done: false };
			putCard(card, payload.column, payload.position);
			cards.set(hash, card);
		}
		if (type === 'remove-card') cards.delete(payload.card);
		const card = cards.get(payload.card);
		if (!card) continue;
		card.lastChange = hash;
		if (type === 'edit-card') {
			const { title = card.title, notes = card.notes, person = card.person, due = card.due, done = card.done } = payload;
			Object.assign(card, { title: title.trim(), notes, person, due, done });
		}
		if (type === 'move-card') {
			putCard(card, payload.column, payload.position);
			card.lastMove = hash;
		}
	}

	const cardsOf = ({ id }) => [...cards.values()].filter(({ column }) => column === id).sort(byPosition);
	return [...columns.values()].map(column => ({ ...column, cards: cardsOf(column) }));
}

export const boardOf = topicStores('board', { columns: columnsFrom });

// Someone may have just removed the column: what is put there goes where its cards went.
export const cardsIn = (columns, column) => columns.find(({ id }) => id === column)?.cards ?? [];

export const findCard = (columns, hash) => columns.flatMap(({ cards }) => cards).find(card => card.hash === hash);

// ---- Where a card goes ----

// Not in the very middle: two people who put a card in the same place at once
// would give both the same position, and nothing could go between them.
function positionBetween(before, after) {
	const lowest = before ?? (after ?? 1) - 1;
	const highest = after ?? lowest + 1;
	return lowest + (highest - lowest) * (0.25 + Math.random() / 2);
}

/** `{ column, position }` right before the card `before`, or after all of them without it. */
export function placeIn(columns, column, { before, moving } = {}) {
	const cards = cardsIn(columns, column).filter(({ hash }) => hash !== moving);
	const found = cards.findIndex(({ hash }) => hash === before);
	const index = found === -1 ? cards.length : found;
	return { column, position: positionBetween(cards[index - 1]?.position, cards[index]?.position) };
}

/** As the board will be once the card is moved. */
export function withCardAt(columns, card, { column, position }) {
	return columns.map(one => {
		const others = one.cards.filter(({ hash }) => hash !== card.hash);
		return { ...one, cards: one.id === column ? [...others, { ...card, position }].sort(byPosition) : others };
	});
}

// Naming the change it follows puts one after it, whatever the clocks of the phones say.
const changeOf = ({ hash, lastChange }) => ({ card: hash, ...(lastChange && { after: lastChange }) });

export const editCard = (card, changes) => write(boardTopic, 'edit-card', { ...changeOf(card), ...changes });
export const moveCard = (card, place) => write(boardTopic, 'move-card', { ...changeOf(card), ...place });

/** Its cards go after those of the other column, in the order they had. */
export const removeColumn = (column, other) =>
	write(boardTopic, 'remove-column', {
		column: column.id,
		cardsTo: other.id,
		moveBy: 1 + (other.cards.at(-1)?.position ?? 0) - (column.cards[0]?.position ?? 0),
	});
