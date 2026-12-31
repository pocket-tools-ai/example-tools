import { createOperation } from './__api.js';
import { itemsTopic } from './items.js';
import { importFromOriginalWith } from './lib/call-original.js';

async function writePart({ items }) {
	for (const item of items) {
		if (item.quantity > 0) {
			await createOperation(itemsTopic, 'add-item', item);
			continue;
		}
		// Nothing is added at 0: it runs out just after.
		const added = await createOperation(itemsTopic, 'add-item', { ...item, quantity: 1 });
		await createOperation(itemsTopic, 'change-quantity', { item: added, by: -1 });
	}
}

export const importFromOriginal = () => importFromOriginalWith('export-pantry', writePart);
