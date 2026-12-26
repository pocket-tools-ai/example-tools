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

const plainText = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function call({ ingredient = '' }, ctx) {
	const topicId = ctx.topic('recipes');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const byHash = new Map();
	for (const { hash, type, payload } of inOrder(logs)) {
		const { recipe, ...changes } = payload;
		if (type === 'add-recipe') byHash.set(hash, payload);
		if (type === 'edit-recipe' && byHash.has(recipe)) byHash.set(recipe, { ...byHash.get(recipe), ...changes });
		if (type === 'remove-recipe') byHash.delete(recipe);
	}
	const wanted = plainText(ingredient);
	const hasIt = ({ ingredients }) => !wanted || ingredients.some(({ name }) => plainText(name).includes(wanted));
	const known = ({ title, servings, ingredients }) => ({ title, servings, ingredients });
	return { recipes: [...byHash.values()].filter(hasIt).map(known) };
}
