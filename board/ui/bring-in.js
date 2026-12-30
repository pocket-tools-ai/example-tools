import { createOperation } from './__api.js';
import { boardTopic } from './board.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';

const START_COLUMNS = { todo: 'Per fer', doing: 'Fent', done: 'Fet' };

async function columnFor({ start, name }) {
	if (!start) return createOperation(boardTopic, 'add-column', { name });
	if (name !== START_COLUMNS[start]) await createOperation(boardTopic, 'edit-column', { column: start, name });
	return start;
}

async function writeAll({ columns }) {
	const written = [];
	for (const column of columns) {
		const id = await columnFor(column);
		written.push(id);
		for (const [position, { title, done, ...rest }] of column.cards.entries()) {
			const card = await createOperation(boardTopic, 'add-card', { title, column: id, position });
			// In the column of what is done, a card is done from the start.
			const changes = { ...rest, ...(done !== (id === 'done') && { done }) };
			if (Object.keys(changes).length > 0) await createOperation(boardTopic, 'edit-card', { card, ...changes });
		}
	}
	const removed = Object.keys(START_COLUMNS).filter(column => !written.includes(column));
	for (const column of removed) await createOperation(boardTopic, 'remove-column', { column, cardsTo: written[0], moveBy: 0 });
}

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-board', isEmpty: () => isTopicEmpty(boardTopic), writeAll });
