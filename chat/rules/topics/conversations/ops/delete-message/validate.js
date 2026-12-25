export function validate(op, ctx) {
	const message = ctx.get(op.payload.message);
	return message.type === 'send' && message.author === op.author;
}
