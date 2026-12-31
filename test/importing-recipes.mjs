// A clone of the recipe book imports what the person chooses of its original: `node test/importing-recipes.mjs ios`.
import assert from 'node:assert/strict'; import { open } from './drive.mjs';
const [theme, dark] = process.argv.slice(2); const t = await open('recipes', theme, { dark: !!dark }); const { b, run, until, click, sim } = t;
const reload = async who => { await run(who, 'w.location.reload()'); await b.pause(1200); };
const titles = () => run('marta', 'return (w.top.shared.ops.get("recipes/") ?? []).map(o => o.payload.title)');
const answer = body => b.execute(new Function(`window.answers = { 'export-recipe-book': ${body} }`));
// What the function gives of what is written, in its parts.
const exported = () => run('marta', `return w.eval("import('./functions/export-recipe-book/index.js')").then(async ({ call }) => {
	const { ops, blobs } = w.top.shared, bytes = new Map(), all = ops.get('recipes/');
	for (const [hash, url] of blobs) bytes.set(hash, w.btoa(String.fromCharCode(...new Uint8Array(await (await w.fetch(url)).arrayBuffer()))));
	const ctx = { topic: () => 'recipes/', readBlob: hash => bytes.get(hash), allLogsForTopic: () => [{ logId: 'marta', length: all.length }], getLog: () => all };
	const parts = []; for (let from = 0; from !== undefined; from = parts.at(-1).next) parts.push(call({ from }, ctx));
	return JSON.parse(JSON.stringify(parts)); })`);
try {
	for (const who of ['marta', 'joan']) await until(who, "$('.page-current #empty')");
	assert.ok(!(await run('marta', 'return !!$("#import")')), 'no clone, nothing to import');

	// The original: seven, for more than one part, with a photo.
	await run('marta', `return w.eval("import('./__api.js')").then(async api => { const c = d.createElement('canvas'); c.width = c.height = 8;
		for (const [i, title] of ['Truita', 'Crema', 'Coca', 'Arròs', 'Sopa', 'Pa', 'Flam'].entries()) await api.createOperation('recipes/', 'add-recipe', { title, servings: i + 1, ingredients: [{ name: 'Sal' }], steps: ['Fes-ho.'] }, { blobs: i ? [] : [await api.storeBlob(c.toDataURL('image/jpeg').split(',')[1], 'image/jpeg')] }); })`);
	const parts = await exported(); assert.equal(parts.length, 2); const original = parts.flatMap(({ recipes }) => recipes); assert.ok(original[0].photo);

	await b.execute(parts => { window.shared.ops.clear(); window.parts = parts; window.clonedFrom = { marta: 'original' }; }, parts);
	for (const who of ['marta', 'joan']) await reload(who);
	assert.ok(!(await run('joan', 'return !!$("#import")')), 'who was invited has nothing to import'); await until('marta', "$('#import')"); await t.shot('offered');
	assert.deepEqual(await run('marta', 'return w.top.shared.called ?? []'), [], 'nothing is asked before a tap');

	// They say no, or it cannot be read.
	await answer("() => { throw new Error('no other tool answers this'); }"); await click('marta', '#import'); assert.ok(!(await run('marta', 'return !!$(".popup.modal-in, .toast.modal-in")')));
	await answer("() => { throw new Error('it took too long'); }"); await click('marta', '#import'); await until('marta', "$('.toast.modal-in')?.textContent.includes('No s’han pogut llegir')"); assert.ok(!(await run('marta', 'return !!$(".popup.modal-in")')));

	// All but one, cut halfway: trying again writes only the rest.
	await answer('({ from }) => window.parts[from ? 1 : 0]'); await click('marta', '#import'); await until('marta', "all('#found input').length === 7"); await b.pause(400); assert.ok(await run('marta', 'return all("#found input").every(e => e.checked)')); await t.shot('choosing');
	assert.ok(await run('marta', 'return w.top.shared.called.every(c => c.tool === "original")'), 'only the original is asked');
	await run('marta', 'all("#found li").find(e => e.textContent.includes("Sopa")).querySelector("input").click()'); await sim('{ left: 2, fails: m => m === "createOperation" && window.sim.left-- <= 0 }');
	await click('marta', '#import-chosen'); await until('marta', "$('.toast.modal-in')?.textContent.includes('No s’han pogut importar')"); assert.deepEqual(await titles(), ['Truita', 'Crema']); assert.equal(await run('marta', 'return all("#found input:checked").length'), 4);
	await sim('{}'); await run('marta', '$("#import-chosen").click(); $("#import-chosen").click()'); await until('marta', "!$('#import-recipes')"); assert.deepEqual(await titles(), ['Truita', 'Crema', 'Coca', 'Arròs', 'Pa', 'Flam']);
	assert.deepEqual((await exported()).flatMap(({ recipes }) => recipes), original.filter(({ title }) => title !== 'Sopa')); await b.pause(400); await t.shot('imported');
	assert.ok(!(await run('marta', 'return !!$("#import")'))); await reload('marta'); await until('marta', "$('#recipes li')"); assert.ok(!(await run('marta', 'return !!$("#import")')), 'with something in it, it is offered no more');
	assert.deepEqual(await t.errors(), []); console.log('importing recipes', theme, dark ?? 'light', 'all good');
} catch (e) { console.log('importing recipes', theme, 'FAILED', e.stack.slice(0, 700), await t.errors()); await t.shot('failed'); process.exitCode = 1; } finally { await t.close(); }
