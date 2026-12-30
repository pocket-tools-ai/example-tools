// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// recipes are as recipesFrom has it in ui/recipes.js.
function inOrder(logs) {
	const known = new Set(logs.flatMap(log => log.ops.map(op => op.hash)));
	const timeOf = new Map();
	const waiting = logs.map(({ ops }) => ({ ops, next: 0, last: -Infinity }));
	for (let moved = true; moved; ) {
		moved = false;
		for (const log of waiting) {
			while (log.next < log.ops.length) {
				const op = log.ops[log.next];
				const named = Object.values(op.payload).filter(value => known.has(value));
				if (named.some(hash => !timeOf.has(hash))) break;
				log.last = Math.max(op.timestamp, log.last + 1, ...named.map(hash => timeOf.get(hash) + 1));
				timeOf.set(op.hash, log.last);
				log.next++;
				moved = true;
			}
		}
	}
	return logs
		.flatMap(log => log.ops)
		.filter(op => timeOf.has(op.hash))
		.sort((a, b) => timeOf.get(a.hash) - timeOf.get(b.hash) || (a.hash < b.hash ? -1 : 1));
}

function recipesFrom(ctx) {
	const topicId = ctx.topic('recipes');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const byHash = new Map();
	for (const { hash, type, payload, blobs } of inOrder(logs)) {
		const { recipe, after, withoutPicture, ...changes } = payload;
		if (type === 'add-recipe') byHash.set(hash, { ...payload, picture: blobs[0] });
		if (type === 'edit-recipe' && byHash.has(recipe)) {
			const before = byHash.get(recipe);
			byHash.set(recipe, { ...before, ...changes, picture: withoutPicture ? undefined : (blobs[0] ?? before.picture) });
		}
		if (type === 'remove-recipe') byHash.delete(recipe);
	}
	return [...byHash.values()];
}

function photoOf(picture, ctx) {
	if (!picture) return {};
	try {
		return { photo: ctx.readBlob(picture) };
	} catch {
		// It has not reached this device: the recipe goes without it.
		return {};
	}
}

// Photos weigh: few enough for one answer.
const RECIPES_AT_ONCE = 5;

export function call({ from = 0 }, ctx) {
	const all = recipesFrom(ctx);
	const end = from + RECIPES_AT_ONCE;
	const recipes = all.slice(from, end).map(({ title, servings, ingredients, steps, picture }) => ({ title, servings, ingredients, steps, ...photoOf(picture, ctx) }));
	return { recipes, ...(end < all.length && { next: end }) };
}
