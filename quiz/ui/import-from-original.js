import { createOperation } from './__api.js';
import { importFromOriginalWith } from './lib/call-original.js';
import { quizzesTopic } from './quizzes.js';

async function writePart({ quizzes }) {
	for (const quiz of quizzes) await createOperation(quizzesTopic, 'add-quiz', quiz);
}

export const importFromOriginal = () => importFromOriginalWith('export-quizzes', writePart);
