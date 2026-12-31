// An example opened in English says nothing in Catalan, as far as its first screen and its form go: `node test/in-english.mjs tasks md`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { open } from './drive.mjs';
const [tool, theme] = process.argv.slice(2);
const messagesIn = language => JSON.parse(readFileSync(`${tool}/translations/${language}.json`, 'utf8')).messages;
const english = new Set(Object.values(messagesIn('en')).map(String));
const catalan = Object.values(messagesIn('ca')).filter(text => typeof text === 'string' && !text.includes('{') && !english.has(text));
const t = await open(tool, `${theme},en`);
const saidIn = who => t.run(who, `
	const walker = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
	const said = all('[aria-label], [placeholder]').flatMap(e => [e.getAttribute('aria-label'), e.getAttribute('placeholder')]);
	while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('script, style')) said.push(walker.currentNode.textContent.trim());
	return said.filter(Boolean)`);
const isAllInEnglish = async () => {
	const said = await saidIn('marta');
	assert.deepEqual(said.filter(text => catalan.includes(text)), [], `${tool} ${theme}`);
	assert.ok(!said.some(text => /undefined|\{\w+\}/.test(text)), `${tool} ${theme} says all its values`);
};
await t.until('marta', "!$('#loading')");
await t.b.pause(500);
assert.equal(await t.run('marta', 'return d.documentElement.lang'), 'en');
await isAllInEnglish();
await t.shot('english');
const adds = await t.run('marta', "return $('#add-button') ? '#add-button' : $('#new-match') ? '#new-match' : null");
if (adds) {
	await t.click('marta', adds);
	if (await t.run('marta', "return !!$('#permission #allow')")) await t.click('marta', '#permission #allow');
	await t.b.pause(400);
	await isAllInEnglish();
	await t.shot('english-form');
}
assert.deepEqual(await t.errors(), []);
await t.close();
console.log(tool, theme, 'in English');
