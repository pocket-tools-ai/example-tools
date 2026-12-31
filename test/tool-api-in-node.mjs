// Lets a test read a tool's own modules in Node, where there is no page and so no `__api.js`: `node --import ./test/tool-api-in-node.mjs`.
import { registerHooks } from 'node:module';
const source = `
	export const language = 'ca';
	export const translate = key => key;`;
registerHooks({
	resolve: (specifier, context, next) => (specifier.endsWith('/__api.js') ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true } : next(specifier, context)),
});
