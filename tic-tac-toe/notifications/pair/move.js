// Only whoever plays with its author follows this topic.
export function notify(op, ctx) {
	if (op.author === ctx.me) return null;
	return { title: ctx.translate('the_game_name'), body: ctx.translate('they_moved') };
}
