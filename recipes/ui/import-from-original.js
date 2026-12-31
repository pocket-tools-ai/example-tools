import { createOperation, storeBlob } from './__api.js';
import { importFromOriginalWith } from './lib/call-original.js';
import { recipesTopic } from './recipes.js';

async function writePart({ recipes }) {
	for (const { photo, ...recipe } of recipes) {
		const blobs = photo ? [await storeBlob(photo, 'image/jpeg', { topic: recipesTopic })] : [];
		await createOperation(recipesTopic, 'add-recipe', recipe, { blobs });
	}
}

export const importFromOriginal = () => importFromOriginalWith('export-recipe-book', writePart);
