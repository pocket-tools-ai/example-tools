// What tools ask each other for has the same definition, word for word, in all of them, and each has a README.
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
const known = new Map();
for (const file of globSync('*/{functions/*/definition.json,external-functions/*.json}')) {
	const definition = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')));
	const { name } = JSON.parse(definition);
	assert.equal(definition, known.get(name) ?? definition, `${file} is not as the others have ${name}`);
	known.set(name, definition);
}
for (const { folder } of JSON.parse(readFileSync('index.json', 'utf8')).examples) for (const file of ['README.md', 'AGENTS.md', 'scenarios.json']) assert.ok(existsSync(`${folder}/${file}`), `${folder} has no ${file}`);
console.log('definitions', [...known.keys()].sort().join(' '));
