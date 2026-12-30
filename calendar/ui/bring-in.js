import { createOperation } from './__api.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';

export function bringIn(eventsTopic) {
	const writeAll = async ({ events }) => {
		for (const event of events) await createOperation(eventsTopic, 'add-event', event);
	};
	return bringInFromTheOriginal({ exportName: 'export-calendar', isEmpty: () => isTopicEmpty(eventsTopic), writeAll });
}
