export function mutate(_input, ctx) {
	return ctx.createGroup('conversations', { private: true });
}
