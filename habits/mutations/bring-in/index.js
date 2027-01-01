export function mutate({ original }, ctx) {
	if (ctx.query('all-habits').length > 0) return;
	try {
		bringIn(original, ctx);
	} catch (error) {
		// What the app says when the person did not let it.
		if (error.message !== 'no other tool answers this') throw error;
	}
}

function bringIn(original, ctx) {
	writeAll(ctx.queryTool('export-habits', {}, { tool: original }), ctx);
}

function writeAll({ habits }, ctx) {
	if (habits.length === 0) return;
	const topic = ctx.query('my-topics')[0] ?? ctx.createSpace('habits');
	for (const { name, weekdays, weekdayChanges, archived, doneDays } of habits) {
		const { hash: habit } = ctx.createOperation(topic, 'add-habit', { name, weekdays });
		for (const change of weekdayChanges) ctx.createOperation(topic, 'plan-weekday', { habit, ...change });
		for (const day of doneDays) ctx.createOperation(topic, 'mark-day', { habit, day, done: true });
		if (archived) ctx.createOperation(topic, 'edit-habit', { habit, archived });
	}
}
