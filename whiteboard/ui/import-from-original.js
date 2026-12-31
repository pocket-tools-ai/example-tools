import { createOperation } from './__api.js';
import { boardsTopic } from './boards.js';
import { importFromOriginalWith } from './lib/call-original.js';

async function writePart({ boards }) {
	for (const { name, strokes } of boards) {
		const board = await createOperation(boardsTopic, 'add-board', {});
		if (name) await createOperation(boardsTopic, 'rename-board', { board, name });
		for (const stroke of strokes) await createOperation(boardsTopic, 'add-stroke', { board, ...stroke });
	}
}

export const importFromOriginal = () => importFromOriginalWith('export-whiteboards', writePart);
