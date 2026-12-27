// A function cannot import: `inOrder` is as in ui/lib/logs.js, and `columnsFrom`
// as in ui/board.js.
function inOrder(logs) {
	const known = new Set(logs.flatMap(log => log.ops.map(op => op.hash)));
	const timeOf = new Map();
	const waiting = logs.map(({ ops }) => ({ ops, next: 0, last: -Infinity }));
	for (let moved = true; moved; ) {
		moved = false;
		for (const log of waiting) {
			while (log.next < log.ops.length) {
				const op = log.ops[log.next];
				const named = Object.values(op.payload).filter(value => known.has(value));
				if (named.some(hash => !timeOf.has(hash))) break;
				log.last = Math.max(op.timestamp, log.last + 1, ...named.map(hash => timeOf.get(hash) + 1));
				timeOf.set(op.hash, log.last);
				log.next++;
				moved = true;
			}
		}
	}
	return logs
		.flatMap(log => log.ops)
		.filter(op => timeOf.has(op.hash))
		.sort((a, b) => timeOf.get(a.hash) - timeOf.get(b.hash) || (a.hash < b.hash ? -1 : 1));
}

const byPosition = (a, b) => a.position - b.position || (a.hash < b.hash ? -1 : 1);

function columnsFrom(ops) {
	// Nobody writes the first ones, or two people opening an empty board would each make theirs.
	const columns = new Map([['todo', 'Per fer'], ['doing', 'Fent'], ['done', 'Fet']].map(([id, name]) => [id, { id, name }]));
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

function readColumns(topicId, ctx) {
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	return columnsFrom(inOrder(logs));
}

function cardsFrom(ctx) {
	const topicId = ctx.topic('board');
	const cards = new Map(readColumns(topicId, ctx).flatMap(column => column.cards.map(card => [card.hash, card])));
	return { topicId, cards };
}

const known = ({ hash, title, done, due }) => ({ id: hash, title, done, ...(due && { due }) });

// One edit with all that changes, after the card's last change, as the page's are.
export function call({ id, title, done, notes, due }, ctx) {
	const { topicId, cards } = cardsFrom(ctx);
	const card = cards.get(id);
	if (!card) return { changed: false };
	const changes = {
		...(title !== undefined && { title: title.trim() }),
		...(done !== undefined && { done }),
		...(notes !== undefined && { notes: notes?.trim() || null }),
		...(due !== undefined && { due }),
	};
	if (Object.keys(changes).length > 0) ctx.createOperation(topicId, 'edit-card', { card: id, ...(card.lastChange && { after: card.lastChange }), ...changes });
	return { changed: true };
}
