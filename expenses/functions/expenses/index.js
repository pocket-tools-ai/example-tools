// A function cannot import: `inOrder` is as in ui/lib/logs.js, and the rest down
// to `opsOf` as in ui/ledger.js.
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

const personByName = name => `name:${name}`;
const nameWithoutTool = person => (person.startsWith('name:') ? person.slice(5) : null);

/** Whoever comes first pays the cents left over: the same on every device, and the sum is exact. */
function splitEqually(amount, among) {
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

function ledgerFrom(ops) {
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
	return { entries, ownerOfName, lastPaymentBetween: (from, to) => lastPayments.get(pair(from, to)) };
}

function opsOf(topicType, ctx) {
	const topicId = ctx.topic(topicType);
	return inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) })));
}

function namesFrom(ops, { ownerOfName }) {
	const names = new Map();
	for (const [person, owner] of ownerOfName) names.set(owner, nameWithoutTool(person));
	for (const { author, payload } of ops) names.set(author, payload.name.trim());
	return person => nameWithoutTool(person) ?? names.get(person) ?? 'algú';
}

export function call({ from, to }, ctx) {
	const ledger = ledgerFrom(opsOf('expenses', ctx));
	const nameOf = namesFrom(opsOf('profiles', ctx), ledger);
	const me = ctx.me();
	const expenses = ledger.entries
		.filter(({ isExpense, day }) => isExpense && day >= from && day <= to)
		.map(({ title, day, amount, shares, payer }) => ({
			title: title.trim(),
			day,
			amount: amount / 100,
			currency: 'EUR',
			share: (shares.get(me) ?? 0) / 100,
			paid_by: nameOf(payer),
			by_the_person: payer === me,
		}));
	return { expenses };
}
