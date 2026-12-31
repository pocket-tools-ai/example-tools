import { createOperation } from './__api.js';
import { topicForNewHabits } from './habits.js';
import { importFromOriginalWith } from './lib/call-original.js';

async function writePart({ habits }) {
	if (habits.length === 0) return;
	const topicId = await topicForNewHabits();
	for (const { name, weekdays, weekdayChanges, archived, doneDays } of habits) {
		const habit = await createOperation(topicId, 'add-habit', { name, weekdays });
		for (const change of weekdayChanges) await createOperation(topicId, 'plan-weekday', { habit, ...change });
		for (const day of doneDays) await createOperation(topicId, 'mark-day', { habit, day, done: true });
		if (archived) await createOperation(topicId, 'edit-habit', { habit, archived });
	}
}

export const importFromOriginal = () => importFromOriginalWith('export-habits', writePart);
