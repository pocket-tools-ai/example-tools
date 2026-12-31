// A clone has what its original exports, and exports the same: `node test/importing-from-original.mjs recipes`.
import assert from 'node:assert/strict'; import { existsSync, globSync, readFileSync } from 'node:fs'; import path from 'node:path';
import { open } from './drive.mjs';
const chosen = process.argv.slice(2);
const exporting = globSync('*/ui/import-from-original.js').map(file => path.dirname(path.dirname(file))).filter(tool => chosen.length === 0 || chosen.includes(tool)).sort();

// What its scenarios write, as Marta and Joan, with a photo wherever one may go.
const fillFromScenarios = async ({ run }, tool) => {
	const written = {};
	for (const [topicType, steps] of Object.entries(JSON.parse(readFileSync(`${tool}/scenarios.json`)))) {
		if (topicType === 'profiles') continue;
		const isPrivate = JSON.parse(readFileSync(`${tool}/rules/topics/${topicType}/topic.json`)).private;
		const key = tool === 'documents' && topicType === 'document' ? written.acta : '';
		const topicId = isPrivate ? await run('marta', 'return w.eval("import(\'./__api.js\')").then(api => api.createSpace(a[0]))', topicType) : `${topicType}/${key}`;
		for (const { name, author, type, payload, refused } of steps) {
			if (refused) continue;
			const said = JSON.parse(JSON.stringify(payload), (_key, value) => (value?.$step ? (written[value.$step] ?? 'none') : value));
			const hash = await run(isPrivate || author !== 'joan' ? 'marta' : 'joan', `return w.eval("import('./__api.js')").then(async api => {
				const c = d.createElement("canvas"); c.width = c.height = 8; const blobs = a[1] === "add-recipe" ? [await api.storeBlob(c.toDataURL("image/jpeg").split(",")[1], "image/jpeg")] : [];
				await api.createOperation(a[0], a[1], a[2], { blobs }); return w.top.shared.ops.get(a[0]).at(-1).hash; }).catch(() => null)`, topicId, type, said);
			if (name && hash) written[name] = hash;
		}
	}
};

// Runs the function as the app would, on what there is, until there is no `next`.
const exported = ({ run }, name) =>
	run('marta', `return w.eval("import('./functions/" + a[0] + "/index.js')").then(async ({ call }) => {
		const { ops, members, blobs } = w.top.shared, bytes = new Map();
		for (const [hash, url] of blobs) { const all = new Uint8Array(await (await w.fetch(url)).arrayBuffer()); bytes.set(hash, w.btoa(String.fromCharCode(...all))); }
		const of = topicId => ops.get(topicId) ?? [], log = (topicId, logId) => of(topicId).filter(o => o.logId === logId);
		const ctx = { me: () => 'marta', topic: (type, key = '') => type + '/' + key, readBlob: hash => bytes.get(hash), getLog: (topicId, logId, start, end) => log(topicId, logId).slice(start, end),
			listTopics: () => [...members.keys()].map(id => ({ kind: 'space', id, topicType: id.split('/')[0] })), allLogsForTopic: topicId => [...new Set(of(topicId).map(o => o.logId))].map(logId => ({ logId, author: logId, length: log(topicId, logId).length })) };
		const parts = []; for (let from = 0; from !== undefined; from = parts.at(-1).next) parts.push(JSON.parse(JSON.stringify(call(from ? { from } : {}, ctx))));
		return parts; })`, name);
const together = parts => parts.flatMap(({ next, ...part }) => Object.values(part)[0]);
// The same text can be made of other updates.
const comparable = async ({ run }, tool, things) => {
	if (tool !== 'documents') return things;
	return Promise.all(things.map(async ({ title, updates }) => ({ title, text: await run('marta', 'return w.eval("import(\'./shared-text.js\')").then(m => m.textFromUpdates(a[0]))', updates) })));
};
const reload = async ({ run, b }, who) => { await run(who, 'w.location.reload()'); await b.pause(1300); };
const askedFor = ({ run }, name) => run('marta', 'return (w.top.shared.called ?? []).filter(c => c.name === a[0]).map(c => c.who)', name);
const operationCount = ({ b }) => b.execute(() => [...window.shared.ops].filter(([id]) => !id.startsWith('profiles/')).flatMap(([, ops]) => ops).length);

let failed = false;
for (const tool of exporting) {
	const t = await open(tool, 'ios');
	const { b, run, until, sim } = t;
	try {
		const name = path.basename(globSync(`${tool}/functions/export-*`)[0]);
		assert.ok(existsSync(`${tool}/external-functions/${name}.json`), 'it calls what it exports');
		assert.equal(readFileSync(`${tool}/functions/${name}/definition.json`, 'utf8'), readFileSync(`${tool}/external-functions/${name}.json`, 'utf8'));
		await b.pause(800); await fillFromScenarios(t, tool);
		const parts = await exported(t, name), original = await comparable(t, tool, together(parts)); assert.ok(original.length > 0, 'there is something to export');

		// Emptied, as a clone is. It is no clone yet, so nothing is asked.
		await b.execute(({ parts, name }) => {
			const { ops, members } = window.shared; ops.clear(); members.clear();
			window.gives = { [name]: ({ from = 0 }) => { let at = 0; while (at < parts.length && from !== (at === 0 ? 0 : parts[at - 1].next)) at++; return parts[at]; } };
			window.answers = window.gives;
		}, { parts, name });
		await reload(t, 'marta'); assert.deepEqual(await askedFor(t, name), []);

		const cloned = () => b.execute(() => { window.clonedFrom = { marta: 'original' }; window.shared.called = []; });
		await cloned(); await b.execute(name => (window.answers = { [name]: () => { throw new Error('no other tool answers this'); } }), name);
		await reload(t, 'marta'); assert.equal(await operationCount(t), 0, 'the person said no'); assert.ok(!(await run('marta', 'return !!$(".dialog.modal-in, .toast.modal-in")')), 'and nothing is said');
		await cloned(); await sim('{ fails: (m, name) => m === "callOne" && name.startsWith("export-") }'); await reload(t, 'marta');
		assert.equal(await operationCount(t), 0, 'the original could not answer'); assert.match(await run('marta', 'return $(".toast.modal-in")?.textContent ?? ""'), /No s’han pogut portar/); await sim('{}');

		await cloned(); await b.execute(() => (window.answers = window.gives)); await reload(t, 'joan'); assert.deepEqual(await askedFor(t, name), [], 'who was invited imports nothing');
		await reload(t, 'marta'); await b.waitUntil(async () => (await operationCount(t)) > 0, { timeout: 8000, timeoutMsg: 'it is imported' }); await until('marta', "!$('.dialog.modal-in')"); await b.pause(300);
		assert.deepEqual(await comparable(t, tool, together(await exported(t, name))), original); await t.shot('imported');
		assert.deepEqual(await askedFor(t, name), parts.map(() => 'marta'), 'each part once');
		assert.ok(await run('marta', 'return w.top.shared.called.filter(c => c.name === a[0]).every(c => c.tool === "original")', name), 'and of the original alone');
		await reload(t, 'marta'); assert.equal((await askedFor(t, name)).length, parts.length, 'and never again');
		assert.deepEqual(await t.errors(), []);
		console.log(tool, 'imports', original.length, 'good');
	} catch (error) { failed = true; console.error(tool, 'importing:', error.message); await t.shot('failed'); }
	await t.close();
}
process.exit(failed ? 1 : 0);
