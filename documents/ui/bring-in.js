import { createOperation } from './__api.js';
import { documentsTopic } from './documents.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';
import { openSharedText, textFromUpdates } from './shared-text.js';

// Written again as it is now: what was deleted and who wrote each thing stay behind.
async function writeText(document, updates) {
	const written = await textFromUpdates(updates);
	if (written.length === 0) return;
	const text = await openSharedText(document);
	text.makeItBe(written, 0);
	await text.saveNow();
	text.close();
}

async function writeAll({ documents }) {
	for (const { title, updates } of documents) {
		const document = await createOperation(documentsTopic, 'add-document', {});
		if (title) await createOperation(documentsTopic, 'rename-document', { document, title });
		await writeText(document, updates);
	}
}

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-documents', isEmpty: () => isTopicEmpty(documentsTopic), writeAll });
