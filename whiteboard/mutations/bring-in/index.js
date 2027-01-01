export function mutate({ original }, ctx) {
	if (ctx.operationsInOrder(ctx.topic('boards')).length > 0) return;
	try {
		bringIn(original, ctx);
	} catch (error) {
		// What the app says when the person did not let it.
		if (error.message !== 'no other tool answers this') throw error;
	}
}

function bringIn(original, ctx) {
	let from;
	do {
		const part = ctx.queryTool('export-whiteboards', from === undefined ? {} : { from }, { tool: original });
		writeAll(part, ctx);
		from = part.next;
	} while (from !== undefined);
}

function writeAll({ boards }, ctx) {
	const topic = ctx.topic('boards');
	for (const { name, strokes } of boards) {
		const { hash: board } = ctx.createOperation(topic, 'add-board', {});
		if (name) ctx.createOperation(topic, 'rename-board', { board, name });
		for (const stroke of strokes) ctx.createOperation(topic, 'add-stroke', { board, ...stroke });
	}
}
