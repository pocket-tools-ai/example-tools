import { language, topic, translate } from './__api.js';
import { topicStores } from './lib/logs.js';

export const recipesTopic = await topic('recipes');

// An edit says only what it changes, so two people changing different things of
// a recipe both keep what they did. A new picture is in its blobs.
function recipesFrom(ops) {
	const byHash = new Map();
	for (const { hash, type, payload, blobs } of ops) {
		const { recipe, after, withoutPicture, ...changes } = payload;
		if (type === 'add-recipe') byHash.set(hash, { ...payload, hash, picture: blobs[0] });
		if (type === 'edit-recipe' && byHash.has(recipe)) {
			const before = byHash.get(recipe);
			const picture = withoutPicture ? undefined : (blobs[0] ?? before.picture);
			byHash.set(recipe, { ...before, ...changes, picture, lastEdit: hash });
		}
		if (type === 'remove-recipe') byHash.delete(recipe);
	}
	return [...byHash.values()].sort((a, b) => a.title.localeCompare(b.title, language));
}

export const recipesOf = topicStores('recipes', { recipes: recipesFrom });

/** To compare what people type: with neither accents nor capitals. */
export const plainText = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const hasInTitleOrIngredients = (recipe, text) =>
	[recipe.title, ...recipe.ingredients.map(({ name }) => name)].some(words => plainText(words).includes(plainText(text)));

export const peopleText = servings => translate('people', { count: servings });
