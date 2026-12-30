import { createOperation } from './__api.js';
import { allHabits, topicForNewHabits } from './habits.js';
import { bringInFromTheOriginal } from './lib/from-the-original.js';

async function writeAll({ habits }) {
	if (habits.length === 0) return;
	const topicId = await topicForNewHabits();
	for (const { name, weekdays, weekdayChanges, archived, doneDays } of habits) {
		const habit = await createOperation(topicId, 'add-habit', { name, weekdays });
		for (const change of weekdayChanges) await createOperation(topicId, 'plan-weekday', { habit, ...change });
		for (const day of doneDays) await createOperation(topicId, 'mark-day', { habit, day, done: true });
		if (archived) await createOperation(topicId, 'edit-habit', { habit, archived });
	}
}

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-habits', isEmpty: async () => allHabits().length === 0, writeAll });
