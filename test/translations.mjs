// Every example says the same in each of its languages, with the same values, and asks for no message there is not.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const placeholdersOf = message => [...new Set(JSON.stringify(message).match(/\{\w+\}/g))].sort();
const { examples } = read('index.json');
for (const { folder } of examples) {
	const { language, translations } = read(`${folder}/manifest.json`);
	const original = read(`${folder}/translations/${language}.json`).messages;
	const code = globSync(`${folder}/{ui/**,functions/*,notifications/*}/*.js`).map(file => readFileSync(file, 'utf8')).join('\n');
	for (const [, key] of code.matchAll(/translate\('([\w-]+)'/g)) assert.ok(key in original, `${folder} has no message ${key}`);
	const functions = globSync([`${folder}/functions/*`, `${folder}/external-functions/*`]).map(path => path.split('/').at(-1).replace('.json', ''));
	for (const [other, { name }] of Object.entries(translations)) {
		const { messages, functionTitles = {} } = read(`${folder}/translations/${other}.json`);
		assert.ok(name, `${folder} has no name in ${other}`);
		assert.deepEqual(Object.keys(messages).sort(), Object.keys(original).sort(), `${folder} does not say the same in ${other}`);
		assert.deepEqual(Object.keys(functionTitles).sort(), [...new Set(functions)].sort(), `${folder} does not title its functions in ${other}`);
		for (const key of Object.keys(original)) {
			assert.equal(typeof messages[key], typeof original[key], `${folder} ${other} ${key}`);
			assert.deepEqual(placeholdersOf(messages[key]), placeholdersOf(original[key]), `${folder} ${other} ${key}`);
		}
	}
}
console.log('translations', examples.length);
