export function query(_input, ctx) {
	return ctx.listTopics().filter(({ kind, topicType }) => kind === 'group' && topicType === 'conversations').map(({ id }) => id);
}
