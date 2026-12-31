export function notify(op, ctx) {
	if (op.author === ctx.me) return null;
	return { title: ctx.translate('new_message'), body: op.payload.text };
}
