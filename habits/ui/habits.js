import { createSpace, listTopics, topicLogs } from './__api.js';
import { today, weekdayOf } from './days.js';
import { inOrder } from './lib/logs.js';
import { sayItWasNotSaved, write } from './lib/screens.js';

// ---- What the habits are, from the operations ----

// Operations come after those they name, so a habit is always here before
// what is about it, unless it was removed.
function habitsFrom(ops, topicId) {
	const byHash = new Map();
	for (const { hash, type, payload } of ops) {
		if (type === 'add-habit') {
			const { name, weekdays } = payload;
			byHash.set(hash, { hash, topicId, name: name.trim(), weekdays, weekdayChanges: [], isArchived: false, doneDays: new Set() });
		}
		if (type === 'remove-habit') byHash.delete(payload.habit);
		const habit = byHash.get(payload.habit);
		if (!habit) continue;
		habit.lastChange = hash;
		if (type === 'edit-habit') {
			const { name = habit.name, archived = habit.isArchived } = payload;
			Object.assign(habit, { name: name.trim(), isArchived: archived });
		}
		if (type === 'plan-weekday') habit.weekdayChanges.push(payload);
		if (type === 'mark-day') {
			if (payload.done) habit.doneDays.add(payload.day);
			else habit.doneDays.delete(payload.day);
		}
	}
	return [...byHash.values()];
}

/** A weekday taken up today was not missed in the weeks before. */
export function isWeekdayPlanned(habit, weekday, onDay) {
	const change = habit.weekdayChanges.findLast(change => change.weekday === weekday && change.from <= onDay);
	return change ? change.planned : habit.weekdays.includes(weekday);
}

export const isPlannedOn = (habit, day) => isWeekdayPlanned(habit, weekdayOf(day), day);

// ---- Reading them: they are private, in a topic of the person's own ----

// Usually one topic. Two devices that each started theirs make two, and both count.
const habitsByTopic = new Map();
const redraws = new Set();
const redrawAll = () => redraws.forEach(redraw => redraw());

const myTopics = () => [...habitsByTopic.keys()].sort();
export const allHabits = () => myTopics().flatMap(topicId => habitsByTopic.get(topicId));
export const habitWith = hash => allHabits().find(habit => habit.hash === hash);

function follow(topicId) {
	if (habitsByTopic.has(topicId)) return;
	habitsByTopic.set(topicId, []);
	return new Promise(whenRead => {
		topicLogs(topicId, logs => {
			habitsByTopic.set(topicId, habitsFrom(inOrder(logs), topicId));
			redrawAll();
			whenRead();
		});
	});
}

/** Nothing says that there is another one: whoever starts one calls this. */
export async function followMyTopics() {
	const mine = (await listTopics()).filter(({ kind, topicType }) => kind === 'space' && topicType === 'habits');
	await Promise.all(mine.map(({ id }) => follow(id)));
}

// The day changes at midnight with the tool open too, or while the phone sleeps,
// when no timer runs.
let dayDrawn = today();
function redrawOnNewDay() {
	if (dayDrawn === today()) return;
	dayDrawn = today();
	redrawAll();
}
setInterval(redrawOnNewDay, 5000);
document.addEventListener('visibilitychange', () => {
	redrawOnNewDay();
	// Meanwhile, another device of theirs may have started a topic.
	if (!document.hidden) followMyTopics();
});

/** For a component that shows habits, or what day it is. */
export function redrawWithHabits({ $update, $onMounted, $onBeforeUnmount }) {
	$onMounted(() => redraws.add($update));
	$onBeforeUnmount(() => redraws.delete($update));
}

// ---- Writing them ----

export async function topicForNewHabits() {
	await followMyTopics();
	if (myTopics().length === 0) follow(await createSpace('habits'));
	return myTopics()[0];
}

/** Resolves with whether it was written. */
export async function addHabit(habit) {
	let topicId;
	try {
		topicId = await topicForNewHabits();
	} catch (error) {
		sayItWasNotSaved(error);
		return false;
	}
	return write(topicId, 'add-habit', habit);
}

const beingWritten = new Set();

/** Resolves with whether it was written. The same change again, as a double tap asks, waits for the first and does nothing. */
export async function changeHabit({ hash, topicId, lastChange }, type, changes) {
	const change = JSON.stringify([hash, type, changes]);
	if (beingWritten.has(change)) return false;
	beingWritten.add(change);
	// Naming the change it follows puts it after that one, whatever the clocks say.
	const after = type !== 'remove-habit' && lastChange && { after: lastChange };
	const isWritten = await write(topicId, type, { habit: hash, ...changes, ...after });
	beingWritten.delete(change);
	return isWritten;
}

export const markOrUnmark = (habit, day) => changeHabit(habit, 'mark-day', { day, done: !habit.doneDays.has(day) });
