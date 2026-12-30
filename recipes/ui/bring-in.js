import { createOperation, storeBlob } from './__api.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';
import { recipesTopic } from './recipes.js';

async function writeAll({ recipes }) {
	for (const { photo, ...recipe } of recipes) {
		const blobs = photo ? [await storeBlob(photo, 'image/jpeg', { topic: recipesTopic })] : [];
		await createOperation(recipesTopic, 'add-recipe', recipe, { blobs });
	}
}

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-recipe-book', isEmpty: () => isTopicEmpty(recipesTopic), writeAll });
