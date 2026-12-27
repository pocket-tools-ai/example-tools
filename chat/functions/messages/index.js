// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what a
// conversation shows as conversationFrom and groupFrom have it in ui/conversations.js and ui/group.js.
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

const opsOf = (topicId, ctx) => inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) })));

function namesFrom(ctx) {
	const names = new Map();
	for (const { author, payload } of opsOf(ctx.topic('profiles'), ctx)) names.set(author, payload.name.trim());
	return names;
}

// Who is in is what the app says, which a function cannot ask: those invited, and
// those who wrote in it, stand for them. Whoever was told to be out no longer reads it.
function conversationFrom(topicId, invited, ctx) {
	const me = ctx.me();
	const ops = opsOf(topicId, ctx);
	const takenBack = new Set(ops.filter(op => op.type === 'delete-message').map(op => op.payload.message));
	const shown = ops.filter(op => op.type !== 'delete-message' && !takenBack.has(op.hash));
	const people = new Set([...invited, ...ops.map(op => op.author)]);
	const group = { isGroup: ops.some(op => op.type === 'start-group' || op.type === 'edit-group') };
	let isIn = true;
	for (const { type, author, payload } of shown) {
		if ((type === 'start-group' || type === 'edit-group') && payload.name) group.name = payload.name.trim();
		if (type !== 'tell-membership') continue;
		const who = payload.change === 'left' ? author : payload.member;
		if (payload.change === 'added') people.add(who);
		else people.delete(who);
		if (who === me) isIn = payload.change === 'added';
	}
	return { id: topicId, shown, people, isIn, ...group, isGroup: group.isGroup || people.size > 2 };
}

function myConversations(ctx) {
	const invited = new Map();
	for (const { type, payload } of opsOf(ctx.topic('people'), ctx)) {
		if (type === 'invite') invited.set(payload.conversation, [...(invited.get(payload.conversation) ?? []), payload.member]);
	}
	return ctx
		.listTopics()
		.filter(({ kind, topicType }) => kind === 'space' && topicType === 'conversations')
		.map(({ id }) => conversationFrom(id, invited.get(id) ?? [], ctx))
		.filter(({ isIn }) => isIn);
}

const nameOf = (names, person) => names.get(person) || 'algú';

function titleOf(names, { name, people }, me) {
	if (name) return name;
	return [...people].filter(person => person !== me).map(person => nameOf(names, person)).join(', ');
}

// A function has no `Date`. A timestamp is microseconds since 1970, as the author's clock said.
function utcTimeOf(timestamp) {
	const seconds = Math.floor(timestamp / 1e6);
	const days = Math.floor(seconds / 86400);
	const z = days + 719468;
	const era = Math.floor(z / 146097);
	const dayOfEra = z - era * 146097;
	const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365);
	const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
	const shifted = Math.floor((5 * dayOfYear + 2) / 153);
	const day = dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1;
	const month = shifted < 10 ? shifted + 3 : shifted - 9;
	const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
	const two = n => String(n).padStart(2, '0');
	const inDay = seconds - days * 86400;
	return `${year}-${two(month)}-${two(day)}T${two(Math.floor(inDay / 3600))}:${two(Math.floor(inDay / 60) % 60)}:${two(inDay % 60)}Z`;
}

const messageOf = (names, me, conversation, { hash, author, timestamp, payload }) => ({
	id: hash,
	conversation: conversation.id,
	from: nameOf(names, author),
	mine: author === me,
	text: payload.text,
	sent: utcTimeOf(timestamp),
});

export function call({ conversation, limit }, ctx) {
	const names = namesFrom(ctx);
	const me = ctx.me();
	const chosen = myConversations(ctx).filter(({ id }) => conversation === undefined || id === conversation);
	const newestFirst = chosen
		.flatMap(one => one.shown.filter(op => op.type === 'send').map(op => ({ one, op })))
		.sort((a, b) => b.op.timestamp - a.op.timestamp);
	return { messages: newestFirst.slice(0, limit).map(({ one, op }) => messageOf(names, me, one, op)) };
}
