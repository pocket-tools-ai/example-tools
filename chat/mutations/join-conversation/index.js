export function mutate({ conversation }, ctx) {
	ctx.joinGroup('conversations', conversation);
}
