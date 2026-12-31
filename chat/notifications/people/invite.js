// Until the person opens the tool they are not in the conversation, and nothing
// said in it reaches them.
export function notify(op, ctx) {
	if (op.payload.member !== ctx.me) return null;
	return { title: ctx.translate('new_conversation'), body: ctx.translate('you_were_added') };
}
