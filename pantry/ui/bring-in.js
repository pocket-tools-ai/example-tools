import { createOperation } from './__api.js';
import { itemsTopic } from './items.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';

async function writeAll({ items }) {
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

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-pantry', isEmpty: () => isTopicEmpty(itemsTopic), writeAll });
