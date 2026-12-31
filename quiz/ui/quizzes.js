import { language, me, topic, translate } from './__api.js';
import { topicStores } from './lib/logs.js';
import { nameOf } from './lib/profiles.js';

const myId = await me();

export const quizzesTopic = await topic('quizzes');

function quizzesFrom(ops) {
	const byHash = new Map();
	for (const { hash, author, type, payload } of ops) {
		const { quiz: about, ...said } = payload;
		if (type === 'add-quiz') byHash.set(hash, { ...said, hash, author, results: [] });
		if (type === 'remove-quiz') byHash.delete(about);
		const quiz = byHash.get(about);
		if (type === 'edit-quiz' && quiz) Object.assign(quiz, said);
		if (type === 'add-result' && quiz) quiz.results.unshift({ hash, scores: said.scores });
	}
	return [...byHash.values()].reverse();
}

/** `const { quizzes } = await quizzesOf(context)`: the newest first, each with its `results`, the newest first too. */
export const quizzesOf = topicStores('quizzes', { quizzes: quizzesFrom });

/** From the most points to the fewest, each with its `place`, which is the same for those who are even. */
export function rankingOf(scores) {
	const placeOf = ({ points }) => 1 + scores.filter(other => other.points > points).length;
	return scores.map(score => ({ ...score, place: placeOf(score) })).sort((one, other) => one.place - other.place);
}

/** Someone's name where it is not in the middle of a sentence. */
export const nameOnItsOwn = (profiles, person) => (person === myId ? translate('you') : nameOf(profiles, person));

export const pointsText = points => translate('points', { count: points, shown: points.toLocaleString(language) });
