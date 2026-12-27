// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// quizzes are as quizzesFrom has it in ui/quizzes.js.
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

const opsOf = (ctx, topicId) => inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) })));

function quizzesFrom(ctx) {
	const topicId = ctx.topic('quizzes');
	const byHash = new Map();
	for (const { hash, author, type, payload } of opsOf(ctx, topicId)) {
		const { quiz: about, ...said } = payload;
		if (type === 'add-quiz') byHash.set(hash, { ...said, id: hash, author, results: [] });
		if (type === 'remove-quiz') byHash.delete(about);
		const quiz = byHash.get(about);
		if (type === 'edit-quiz' && quiz) Object.assign(quiz, said);
		if (type === 'add-result' && quiz) quiz.results.unshift({ scores: said.scores });
	}
	return { topicId, byHash };
}

// As the form writes them, and only what changes.
const inOneLine = text => text.trim().replace(/\s+/g, ' ');
const written = questions => questions.map(({ text, answers, right, seconds }) => ({ text: inOneLine(text), answers: answers.map(inOneLine), right, seconds }));

export function call({ id, title, questions }, ctx) {
	const { topicId, byHash } = quizzesFrom(ctx);
	const quiz = byHash.get(id);
	if (!quiz) return { changed: false };
	const now = { ...(title !== undefined && { title: inOneLine(title) }), ...(questions !== undefined && { questions: written(questions) }) };
	const changes = Object.fromEntries(Object.entries(now).filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(quiz[field])));
	if (Object.keys(changes).length > 0) ctx.createOperation(topicId, 'edit-quiz', { quiz: id, ...changes });
	return { changed: true };
}
