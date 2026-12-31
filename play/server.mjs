// Every example in a browser, as two people side by side: `node play/server.mjs`.
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const port = Number(process.env.PORT ?? 4180);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const tools = () => readdirSync(root).filter(folder => existsSync(path.join(root, folder, 'manifest.json')));

const read = (...file) => JSON.parse(readFileSync(path.join(root, ...file), 'utf8'));

// As the app does, before any code of the tool: what it says, in one language.
function textsScript(tool, language) {
	const { name, translations } = read(tool, 'manifest.json');
	const { messages } = read(tool, 'translations', `${language}.json`);
	const texts = { language, name: translations[language]?.name ?? name, messages };
	return `window.toolTexts = ${JSON.stringify(texts)};\ndocument.documentElement.lang = window.toolTexts.language;`;
}

const page = () => `<!doctype html><meta charset="utf-8"><title>Examples</title>
<style>body{margin:0;font:15px system-ui;background:#ddd}nav{display:flex;gap:8px;padding:12px;flex-wrap:wrap}main{display:flex;gap:24px;justify-content:center}
iframe{border:0;border-radius:24px;width:390px;height:min(780px,calc(100vh - 110px));background:#fff}figure{margin:0;text-align:center}</style>
<nav><select id="tool">${tools().map(tool => `<option>${tool}</option>`).join('')}</select>
<select id="theme"><option value="ios">iOS</option><option value="md">Android</option></select><select id="language"><option value="ca">Català</option><option value="en">English</option></select><button id="restart">Start again</button></nav>
<main><figure>Marta<br><iframe id="marta"></iframe></figure><figure>Joan<br><iframe id="joan"></iframe></figure></main>
<script>
const at = id => document.getElementById(id);
const [tool = at('tool').value, theme = 'ios', language = 'ca'] = location.hash.slice(1).split(',').filter(Boolean);
[at('tool').value, at('theme').value, at('language').value] = [tool, theme, language];
for (const who of ['marta', 'joan']) at(who).src = '/' + at('tool').value + '/?theme=' + at('theme').value + '&as=' + who + '&languages=' + language;
const show = () => { location.hash = at('tool').value + ',' + at('theme').value + ',' + at('language').value; location.reload(); };
at('tool').onchange = at('theme').onchange = at('language').onchange = at('restart').onclick = show;
</script>`;

http
	.createServer((request, response) => {
		const { pathname, searchParams } = new URL(request.url, 'http://localhost');
		const language = searchParams.get('languages') === 'en' ? 'en' : 'ca';
		if (pathname === '/') return response.writeHead(200, { 'content-type': 'text/html' }).end(page());
		const [, tool, ...rest] = pathname.split('/');
		const file = rest.join('/') || 'index.html';
		const from = { '__api.js': path.join(root, 'play/tool-api.js'), 'manifest.json': path.join(root, tool, 'manifest.json') }[file] ?? path.join(root, tool, /^(rules|functions|external-functions)\//.test(file) ? '' : 'ui', file);
		if (file === '__texts.js') return response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }).end(textsScript(tool, language));
		if (!from.startsWith(root + path.sep) || !existsSync(from) || !statSync(from).isFile()) return response.writeHead(404).end();
		response.writeHead(200, { 'content-type': types[path.extname(from)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
		if (file !== 'index.html') return createReadStream(from).pipe(response);
		const texts = `<script src="__texts.js?languages=${language}"></script>`;
		response.end(readFileSync(from, 'utf8').replace(/<!doctype html>/i, doctype => doctype + texts));
	})
	.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
