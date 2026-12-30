import { createOperation } from './__api.js';
import { bringInFromTheOriginal, isTopicEmpty } from './lib/from-the-original.js';
import { quizzesTopic } from './quizzes.js';

async function writeAll({ quizzes }) {
	for (const quiz of quizzes) await createOperation(quizzesTopic, 'add-quiz', quiz);
}

export const bringIn = () => bringInFromTheOriginal({ exportName: 'export-quizzes', isEmpty: () => isTopicEmpty(quizzesTopic), writeAll });
