import { createOperation } from './__api.js';
import { importFromOriginalWith } from './lib/call-original.js';

export function importFromOriginal(itemsTopic) {
	const writePart = async ({ items }) => {
		for (const { text, done } of items) {
			const item = await createOperation(itemsTopic, 'add-item', { text });
			if (done) await createOperation(itemsTopic, 'check-item', { item, done });
		}
	};
	return importFromOriginalWith('export-task-list', writePart);
}
