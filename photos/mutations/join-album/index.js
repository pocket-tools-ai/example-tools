export function mutate({ album }, ctx) {
	ctx.joinGroup('albums', album);
}
