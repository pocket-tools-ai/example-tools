import { createOperation } from './__api.js';
import { boardsTopic } from './boards.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';

async function writeAll({ boards }) {
	for (const { name, strokes } of boards) {
		const board = await createOperation(boardsTopic, 'add-board', {});
		if (name) await createOperation(boardsTopic, 'rename-board', { board, name });
		for (const stroke of strokes) await createOperation(boardsTopic, 'add-stroke', { board, ...stroke });
	}
}

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-whiteboards', isEmpty: () => isTopicEmpty(boardsTopic), writeAll });
