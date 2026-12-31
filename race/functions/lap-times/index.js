// A function cannot import: `inOrder` is as in ui/lib/logs.js, the best laps as
// bestLapsFrom has them in ui/laps.js, and the circuits are those of ui/circuits.js.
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

// The latest name each person gave, as ui/lib/profiles.js has it.
function namesFrom(ctx) {
	const names = new Map();
	for (const { author, payload } of opsOf(ctx, ctx.topic('profiles'))) names.set(author, payload.name.trim());
	return names;
}

// Laps of a circuit that is not here are left out, as the page does.
const CIRCUITS = ['valley', 'desert'];
const nameOfCircuit = (circuit, ctx) => (circuit === 'valley' ? ctx.translate('valley') : ctx.translate('desert'));

function bestLapsFrom(ops) {
	const byCircuit = new Map();
	for (const { hash, author, type, payload } of ops) {
		if (type !== 'add-lap' || !CIRCUITS.includes(payload.circuit)) continue;
		const bestOfEach = byCircuit.get(payload.circuit) ?? byCircuit.set(payload.circuit, new Map()).get(payload.circuit);
		if (payload.time < (bestOfEach.get(author)?.time ?? Infinity)) bestOfEach.set(author, { id: hash, person: author, time: payload.time });
	}
	return CIRCUITS.map(circuit => [circuit, [...(byCircuit.get(circuit)?.values() ?? [])].sort((one, other) => one.time - other.time)]);
}

export function call({ circuit: named }, ctx) {
	const names = namesFrom(ctx);
	const me = ctx.me();
	const isAsked = circuit => named === undefined || nameOfCircuit(circuit, ctx).toLowerCase().includes(named.trim().toLowerCase());
	const laps = bestLapsFrom(opsOf(ctx, ctx.topic('laps')))
		.filter(([circuit]) => isAsked(circuit))
		.flatMap(([circuit, best]) =>
			best.map(({ id, person, time }) => ({ id, circuit: nameOfCircuit(circuit, ctx), name: names.get(person) ?? '', milliseconds: time, by_the_person: person === me })),
		);
	return { laps };
}
