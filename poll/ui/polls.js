import { topic } from './__api.js';
import { capitalized, dayWithWeekday } from './days.js';
import { topicStores } from './lib/logs.js';

export const pollsTopic = await topic('polls');

// The latest vote of each person counts, until the poll is closed: then, those
// that closing it named. No clock could say which came before, and so nobody's
// changes a result that all have seen.
function pollsFrom(ops) {
	const byHash = new Map();
	const everyVote = new Map();
	for (const { hash, author, type, payload } of ops) {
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
	return [...byHash.values()].reverse().map(({ latestVotes, closedWith, ...poll }) => ({
		...poll,
		isClosed: closedWith !== null,
		// Each person's operations arrive on their own, so one of the votes named
		// may still be on its way.
		votes: closedWith ? closedWith.flatMap(hash => everyVote.get(hash) ?? []) : [...latestVotes.values()],
	}));
}

/** `const { polls } = await pollsOf(context)`: the newest first. */
export const pollsOf = topicStores('polls', { polls: pollsFrom });

export const optionText = (poll, option) => (poll.kind === 'days' ? dayWithWeekday(option) : option.trim());

/** As it is on a line of its own. */
export const optionTitle = (poll, option) => (poll.kind === 'days' ? capitalized(optionText(poll, option)) : optionText(poll, option));

export const optionsVotedBy = (poll, person) => poll.votes.find(({ author }) => author === person)?.options ?? [];

// Who unticked all they had ticked has a vote with nothing in it.
export const peopleWhoVoted = poll => poll.votes.filter(({ options }) => options.length > 0).map(({ author }) => author);

export const resultsOf = poll =>
	poll.options.map((option, index) => ({
		option,
		index,
		voters: poll.votes.filter(({ options }) => options.includes(index)).map(({ author }) => author),
	}));

/** The results with the most votes: several when they are even, none when nobody has voted. */
export function leadersOf(poll) {
	const results = resultsOf(poll);
	const most = Math.max(...results.map(({ voters }) => voters.length));
	return most === 0 ? [] : results.filter(({ voters }) => voters.length === most);
}

export const votesText = count => (count === 1 ? '1 vot' : `${count} vots`);
