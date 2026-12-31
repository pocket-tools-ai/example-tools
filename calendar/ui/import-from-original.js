import { createOperation } from './__api.js';
import { importFromOriginalWith } from './lib/call-original.js';

export function importFromOriginal(eventsTopic) {
	const writePart = async ({ events }) => {
		for (const event of events) await createOperation(eventsTopic, 'add-event', event);
	};
	return importFromOriginalWith('export-calendar', writePart);
}
