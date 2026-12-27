// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// habits are as habitsFrom has it in ui/habits.js.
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

function habitsFrom(ops, topicId) {
	const byHash = new Map();
	for (const { hash, type, payload } of ops) {
		if (type === 'add-habit') byHash.set(hash, { id: hash, topicId, name: payload.name.trim(), isArchived: false, doneDays: new Set() });
		if (type === 'remove-habit') byHash.delete(payload.habit);
		const habit = byHash.get(payload.habit);
		if (!habit) continue;
		habit.lastChange = hash;
		if (type === 'edit-habit') {
			const { name = habit.name, archived = habit.isArchived } = payload;
			Object.assign(habit, { name: name.trim(), isArchived: archived });
		}
		if (type === 'mark-day') {
			if (payload.done) habit.doneDays.add(payload.day);
			else habit.doneDays.delete(payload.day);
		}
	}
	return [...byHash.values()];
}

// They are private, in a topic of the person's own: usually one, two if two devices each started theirs.
function myTopics(ctx) {
	return ctx
		.listTopics()
		.filter(({ kind, topicType }) => kind === 'space' && topicType === 'habits')
		.map(({ id }) => id)
		.sort();
}

const allHabits = ctx =>
	myTopics(ctx).flatMap(topicId => habitsFrom(inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }))), topicId));

export function call({ from, to }, ctx) {
	return {
		habits: allHabits(ctx)
			.map(({ id, name, isArchived, doneDays }) => ({ id, name, isArchived, days: [...doneDays].filter(day => day >= from && day <= to).sort() }))
			// One given up still counts on the days it was done.
			.filter(({ isArchived, days }) => !isArchived || days.length > 0)
			.map(({ id, name, days }) => ({ id, name, days })),
	};
}
