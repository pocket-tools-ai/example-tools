import { createOperation } from './__api.js';
import { bookingsTopic } from './bookings.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';

async function writeAll({ things }) {
	for (const thing of things) await createOperation(bookingsTopic, 'add-thing', thing);
}

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-things-to-book', isEmpty: () => isTopicEmpty(bookingsTopic), writeAll });
