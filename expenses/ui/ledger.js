// What everyone has spent and paid back, worked out from the operations. Money
// is whole cents, so that no sum is ever off by one.
//
// A person is the id of whoever has the tool, or `name:Pere` for whoever takes
// part without it. Once Pere has it and says that he is that Pere, all that was
// written about the name is his.

export const personByName = name => `name:${name}`;
export const nameWithoutTool = person => (person.startsWith('name:') ? person.slice(5) : null);

/** Whoever comes first pays the cents left over: the same on every device, and the sum is exact. */
export function splitEqually(amount, among) {
	const each = Math.floor(amount / among.length);
	const leftOver = amount % among.length;
	return [...among].sort().map((person, index) => [person, each + (index < leftOver ? 1 : 0)]);
}

function totalByPerson(amounts) {
	const totals = new Map();
	for (const [person, amount] of amounts) totals.set(person, (totals.get(person) ?? 0) + amount);
	return totals;
}

const pair = (from, to) => JSON.stringify([from, to]);

export function ledgerFrom(ops) {
	const ownerOfName = new Map();
	for (const { author, type, payload } of ops) {
		if (type !== 'claim-name') continue;
		const person = personByName(payload.name);
		if (!ownerOfName.has(person)) ownerOfName.set(person, author);
	}
	const whoIs = person => ownerOfName.get(person) ?? person;

	const byHash = new Map();
	const lastPayments = new Map();
	const firstWritten = new Map();
	const samePayment = new Map();
	for (const { hash, type, payload } of ops) {
		if (type === 'add-expense') byHash.set(hash, { ...payload, hash, isExpense: true });
		if (type === 'edit-expense' && byHash.has(payload.expense)) {
			const { expense, after, ...changes } = payload;
			byHash.set(expense, { ...byHash.get(expense), ...changes, lastEdit: hash });
		}
		if (type === 'add-payment') {
			const { amount, day, after } = payload;
			const [from, to] = [whoIs(payload.from), whoIs(payload.to)];
			// Both may write down the same payment before either sees the other's:
			// alike and after the same one, they are one.
			const payment = JSON.stringify([from, to, amount, after]);
			if (firstWritten.has(payment)) samePayment.set(hash, firstWritten.get(payment));
			else {
				firstWritten.set(payment, hash);
				byHash.set(hash, { hash, from, to, amount, day, isExpense: false });
			}
			lastPayments.set(pair(from, to), hash);
		}
		if (type === 'remove-entry') byHash.delete(samePayment.get(payload.entry) ?? payload.entry);
	}

	const entries = [...byHash.values()].map(entry =>
		entry.isExpense
			? {
					...entry,
					payer: whoIs(entry.payer),
					shares: totalByPerson(splitEqually(entry.amount, entry.among).map(([person, share]) => [whoIs(person), share])),
				}
			: entry,
	);
	return { entries, ownerOfName, whoIs, lastPaymentBetween: (from, to) => lastPayments.get(pair(from, to)) };
}

/** What each person is owed, or owes if it is negative. It adds up to zero. */
export const balancesOf = entries =>
	totalByPerson(
		entries.flatMap(entry =>
			entry.isExpense
				? [[entry.payer, entry.amount], ...[...entry.shares].map(([person, share]) => [person, -share])]
				: [[entry.from, entry.amount], [entry.to, -entry.amount]],
		),
	);

/** The fewest payments that leave everyone even: `{ from, to, amount }`. */
export function fewestPayments(balances) {
	const uneven = [...balances].filter(([, balance]) => balance !== 0).sort(([a], [b]) => (a < b ? -1 : 1));
	return groupsEvenAmongThemselves(uneven).flatMap(paymentsWithin);
}

// A group settles with one payment fewer than people in it, so the more groups
// the better. Finding the most looks at every set of people, twice as many with
// each one more: past twelve, one group is good enough.
function groupsEvenAmongThemselves(people) {
	if (people.length === 0) return [];
	if (people.length > 12) return [people];
	// A set of people is a number, with a bit for each.
	const everyone = 2 ** people.length - 1;
	const sum = [0];
	const mostGroups = [0];
	const without = (set, index) => set ^ (1 << index);
	const membersOf = set => people.map((_, index) => index).filter(index => set & (1 << index));
	const closesGroup = set => (sum[set] === 0 ? 1 : 0);
	for (let set = 1; set <= everyone; set++) {
		const members = membersOf(set);
		sum[set] = sum[without(set, members[0])] + people[members[0]][1];
		mostGroups[set] = closesGroup(set) + Math.max(...members.map(index => mostGroups[without(set, index)]));
	}
	const groups = [];
	for (let set = everyone; set > 0; ) {
		if (closesGroup(set)) groups.push([]);
		const next = membersOf(set).find(index => mostGroups[without(set, index)] === mostGroups[set] - closesGroup(set));
		groups.at(-1).push(people[next]);
		set = without(set, next);
	}
	return groups;
}

function paymentsWithin(group) {
	const largestFirst = (a, b) => b.left - a.left;
	const owing = group.filter(([, balance]) => balance < 0).map(([person, balance]) => ({ person, left: -balance })).sort(largestFirst);
	const owed = group.filter(([, balance]) => balance > 0).map(([person, balance]) => ({ person, left: balance })).sort(largestFirst);
	const payments = [];
	while (owing.length > 0) {
		const amount = Math.min(owing[0].left, owed[0].left);
		payments.push({ from: owing[0].person, to: owed[0].person, amount });
		for (const side of [owing, owed]) {
			side[0].left -= amount;
			if (side[0].left === 0) side.shift();
		}
	}
	return payments;
}
