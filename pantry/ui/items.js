import { language, me, topic } from './__api.js';
import { topicStores } from './lib/logs.js';
import { quantityAfter, rounded } from './quantities.js';

const myId = await me();
export const itemsTopic = await topic('items');

// Operations come after those they name, so an item is always here before
// what is about it, unless it was removed.
function itemsFrom(ops) {
	const byHash = new Map();
	for (const { hash, author, type, payload } of ops) {
		if (type === 'add-item') byHash.set(hash, { ...payload, name: payload.name.trim(), quantity: rounded(payload.quantity), hash, timesIChangedQuantity: 0 });
		if (type === 'remove-item') byHash.delete(payload.item);
		const item = byHash.get(payload.item);
		if (!item) continue;
		item.lastChange = hash;
		if (type === 'edit-item') {
			const { name = item.name, unit = item.unit, expires = item.expires } = payload;
			Object.assign(item, { name: name.trim(), unit, expires });
		}
		if (type === 'change-quantity') {
			item.quantity = quantityAfter(item.quantity, payload.by);
			// What is bought next will have another day.
			if (item.quantity === 0) item.expires = null;
			if (author === myId) item.timesIChangedQuantity++;
		}
	}
	return [...byHash.values()].sort((a, b) => a.name.localeCompare(b.name, language));
}

let latestItems = [];
export const itemsOf = topicStores('items', { items: ops => (latestItems = itemsFrom(ops)) });

/** For what goes on after the screen it began in has closed. `undefined` if someone removed it. */
export const latestItem = hash => latestItems.find(item => item.hash === hash);

/** Naming the change it follows puts one after it, whatever the clocks of the phones say. */
export const changeOf = ({ hash, lastChange }) => ({ item: hash, ...(lastChange && { after: lastChange }) });
