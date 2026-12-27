// A function cannot import: `inOrder` is as in ui/lib/logs.js, and the polls as
// pollsFrom has them in ui/polls.js.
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

// The latest vote of each person counts, until the poll is closed: then, those
// that closing it named.
function pollsFrom(ctx) {
	const topicId = ctx.topic('polls');
	const logs = ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) }));
	const byHash = new Map();
	const everyVote = new Map();
	for (const { hash, author, type, payload } of inOrder(logs)) {
		if (type === 'add-poll') byHash.set(hash, { ...payload, hash, author, latestVotes: new Map(), closedWith: null });
		if (type === 'remove-poll') byHash.delete(payload.poll);
		const poll = byHash.get(payload.poll);
		if (type === 'vote') {
			const vote = { hash, author, options: payload.options };
			everyVote.set(hash, vote);
			poll?.latestVotes.set(author, vote);
		}
		if (type === 'close-poll' && poll) poll.closedWith ??= payload.votes;
	}
	const polls = [...byHash.values()].reverse().map(({ latestVotes, closedWith, ...poll }) => ({
		...poll,
		isClosed: closedWith !== null,
		votes: closedWith ? closedWith.flatMap(hash => everyVote.get(hash) ?? []) : [...latestVotes.values()],
	}));
	return { topicId, polls };
}

function shownPoll({ hash, author, question, kind, options, allowsSeveral, isClosed, votes }, me) {
	return {
		id: hash,
		question: question.trim(),
		kind,
		allows_several: allowsSeveral,
		closed: isClosed,
		asked_by_the_person: author === me,
		options: options.map((option, index) => ({ option: option.trim(), votes: votes.filter(vote => vote.options.includes(index)).length })),
		chosen_by_the_person: votes.find(vote => vote.author === me)?.options ?? [],
	};
}

export function call({ id }, ctx) {
	const { topicId, polls } = pollsFrom(ctx);
	if (!polls.some(({ hash }) => hash === id)) return { removed: false };
	ctx.createOperation(topicId, 'remove-poll', { poll: id });
	return { removed: true };
}
