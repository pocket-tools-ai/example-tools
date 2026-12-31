import { topic, translate } from './__api.js';
import { topicStores } from './lib/logs.js';
import { confirmDestructive, escaped, write } from './lib/screens.js';

export const documentsTopic = await topic('documents');

// Whatever is done to a document puts it last here, and so first in the list.
function documentsFrom(ops) {
	const byHash = new Map();
	for (const { hash, author, type, payload } of ops) {
		if (type === 'add-document') byHash.set(hash, { hash, author, title: '', beginning: '' });
		const document = byHash.get(payload.document);
		if (!document) continue;
		byHash.delete(document.hash);
		if (type === 'remove-document') continue;
		if (type === 'rename-document') document.title = payload.title.trim();
		if (type === 'describe-document') document.beginning = payload.beginning;
		byHash.set(document.hash, document);
	}
	return [...byHash.values()].reverse();
}

let latestOperation;
export const documentsOf = topicStores('documents', {
	documents: ops => {
		latestOperation = ops.at(-1)?.hash;
		return documentsFrom(ops);
	},
});

/** Naming the latest there is puts one after it, whatever the clocks of the phones say. */
export const afterLatest = () => (latestOperation ? { after: latestOperation } : {});

export const titleOf = document => document.title || translate('untitled');

export const renameDocument = (document, title) =>
	write(documentsTopic, 'rename-document', { document, title, ...afterLatest() });

export const askToRemoveDocument = (document, onRemoved = () => {}) =>
	confirmDestructive({
		title: translate('remove_document_title'),
		text: translate('remove_document_text', { title: escaped(titleOf(document)) }),
		action: translate('remove'),
		onConfirm: async () => {
			if (await write(documentsTopic, 'remove-document', { document: document.hash })) onRemoved();
		},
	});
