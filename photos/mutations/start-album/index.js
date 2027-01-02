export function mutate({ name }, ctx) {
	const album = ctx.createGroup('albums', { private: true });
	ctx.createOperation(album, 'name-album', { name });
	return album;
}
