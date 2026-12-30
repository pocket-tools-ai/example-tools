import { createOperation } from './__api.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';

export function bringIn(itemsTopic) {
	const writeAll = async ({ items }) => {
		for (const { text, done } of items) {
			const item = await createOperation(itemsTopic, 'add-item', { text });
			if (done) await createOperation(itemsTopic, 'check-item', { item, done });
		}
	};
	return bringInFromTheOriginal({ exportName: 'export-task-list', isEmpty: () => isTopicEmpty(itemsTopic), writeAll });
}
