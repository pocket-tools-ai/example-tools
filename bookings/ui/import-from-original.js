import { createOperation } from './__api.js';
import { bookingsTopic } from './bookings.js';
import { importFromOriginalWith } from './lib/call-original.js';

async function writePart({ things }) {
	for (const thing of things) await createOperation(bookingsTopic, 'add-thing', thing);
}

export const importFromOriginal = () => importFromOriginalWith('export-things-to-book', writePart);
