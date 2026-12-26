export function call({ titles }, ctx) {
	const items = ctx.topic('items');
	for (const title of titles) ctx.createOperation(items, 'add-item', { text: title.trim() });
	return { added: titles.length };
}
