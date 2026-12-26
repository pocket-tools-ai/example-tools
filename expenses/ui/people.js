import { me } from './__api.js';
import { nameWithoutTool } from './ledger.js';
import { nameOf } from './lib/profiles.js';
import { shownMoney } from './money.js';

const myId = await me();

/**
 * Everyone who can share an expense, `{ name, avatar }` by person, this one
 * first: who has a profile, and who is in the ledger without one.
 */
export function peopleFrom(profiles, { entries, ownerOfName }) {
	const known = new Map();
	for (const entry of entries)
		for (const person of entry.isExpense ? [entry.payer, ...entry.shares.keys()] : [entry.from, entry.to])
			known.set(person, { name: nameWithoutTool(person) ?? '' });
	for (const [person, owner] of ownerOfName) if (known.has(owner)) known.set(owner, { name: nameWithoutTool(person) });
	for (const [person, profile] of profiles) known.set(person, profile);
	if (myId) known.set(myId, known.get(myId) ?? { name: '' });
	const isMe = person => person === myId;
	return new Map([...known].sort(([a, { name: nameA }], [b, { name: nameB }]) => isMe(b) - isMe(a) || nameA.localeCompare(nameB) || (a < b ? -1 : 1)));
}

const shownName = (people, person) => nameWithoutTool(person) ?? nameOf(people, person);

// Kept together, so that no line ends in "a".
const toWhom = (people, person) => `a\u00a0${shownName(people, person)}`;

export const nameInList = (people, person) => (person === myId ? 'Tu' : shownName(people, person));

export const whoPaid = (people, payer) => (payer === myId ? 'Has pagat tu' : `Ha pagat ${shownName(people, payer)}`);

export function whatWasPaid(people, { from, to }) {
	if (from === myId) return `Has pagat ${toWhom(people, to)}`;
	if (to === myId) return `${shownName(people, from)} t’ha pagat`;
	return `${shownName(people, from)} ha pagat ${toWhom(people, to)}`;
}

export function whatIsOwed(people, { from, to, amount }) {
	const money = shownMoney(amount);
	if (from === myId) return `Has de pagar ${money} ${toWhom(people, to)}`;
	if (to === myId) return `${shownName(people, from)} t’ha de pagar ${money}`;
	return `${shownName(people, from)} ha de pagar ${money} ${toWhom(people, to)}`;
}
