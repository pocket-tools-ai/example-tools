// Until the person opens the tool they are not in the album, and nothing of
// what is in it reaches them.
export function notify(op, ctx) {
	if (op.payload.member !== ctx.me) return null;
	return { title: ctx.translate('new_album'), body: ctx.translate('you_were_added') };
}
