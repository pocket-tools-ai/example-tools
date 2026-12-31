export function notify(op, ctx) {
	if (op.author === ctx.me) return null;
	return { title: ctx.translate('new_poll'), body: op.payload.question };
}
