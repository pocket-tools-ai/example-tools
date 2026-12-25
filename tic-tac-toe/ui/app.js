import { createOperation, manifest, me, offerApp, readOnly, topic } from './__api.js';
import { paint } from './board.js';
import { topicStores } from './lib/logs.js';
import { avatarOf, introduceMyself, nameOf, offerToIntroduceMyself, profilesOf, refreshMyProfile } from './lib/profiles.js';
import { keyOfPair, matchesOfPair } from './matches.js';

const { name } = await manifest();
document.title = name;

const myId = await me();

// ---- What two people have played, from the operations of their topic ----

const pairOf = topicStores('pair', { ops: ops => ops });

const LINES = [
	[0, 1, 2], [3, 4, 5], [6, 7, 8],
	[0, 3, 6], [1, 4, 7], [2, 5, 8],
	[0, 4, 8], [2, 4, 6],
];

const lineOf = board => LINES.find(([a, b, c]) => board[a] !== null && board[a] === board[b] && board[a] === board[c]) ?? null;

/** `board` has 0 for who started, 1 for the other. */
function boardAfter(moves) {
	const board = Array(9).fill(null);
	moves.forEach((move, at) => (board[move.payload.cell] = at % 2));
	return board;
}

const isOver = moves => moves.length === 9 || lineOf(boardAfter(moves)) !== null;

function standingOf({ starter, opponent, start, steps }) {
	const players = [starter, opponent];
	const board = boardAfter(steps);
	const line = lineOf(board);
	return {
		board,
		line,
		last: steps.at(-1) ?? start,
		lastCell: steps.at(-1)?.payload.cell ?? null,
		winner: line && players[board[line[0]]],
		over: isOver(steps),
		next: players[steps.length % 2],
	};
}

// Followed by the first page, which stays under every other.
const opsWith = new Map();

/** What this person and another have played: `now` is the last match, going on or over. */
function historyWith(other) {
	const ops = opsWith.get(other)?.value ?? [];
	const matches = matchesOfPair(ops, [myId, other], 'move', isOver).map(standingOf);
	const wonBy = person => matches.filter(({ winner }) => winner === person).length;
	return { matches, now: matches.at(-1) ?? null, mine: wonBy(myId), theirs: wonBy(other) };
}

const isGoingOn = ({ now }) => now !== null && !now.over;
const isMyTurn = history => isGoingOn(history) && history.now.next === myId;
// Someone started it, and this person has not moved in it yet.
const isRequest = history => isMyTurn(history) && history.now.board.filter(mark => mark !== null).length === 1;

// ---- Writing ----

const toast = text => app.toast.show({ text, closeTimeout: 2500 });

// The screen changes when the operation comes back through the log, not here.
async function write(topicId, opType, payload) {
	try {
		await createOperation(topicId, opType, payload);
		return true;
	} catch (error) {
		console.warn(error);
		// Only looking, the app was offered instead.
		if (!readOnly) toast('No s’ha pogut desar');
		return false;
	}
}

// What was just written comes back through the log a moment later.
async function onceHere(find) {
	for (let tries = 0; tries < 100 && !find(); tries++) await new Promise(resolve => setTimeout(resolve, 50));
	return find();
}

const startAfter = (topicId, previous) => write(topicId, 'start', previous ? { after: previous.last.hash } : {});

// ---- Bars ----

// Material's top app bar is the page's own ground until the page scrolls
// under it; iOS's bar is always there.
const navbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar');
// The first page of an iOS app has a large title that shrinks as it scrolls.
const firstNavbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar navbar-large');

// ---- The matches, those waiting for this person first ----

const lastPlayed = ({ now }) => now?.last.timestamp ?? 0;
const othersIn = profiles => [...profiles.keys()].filter(person => person !== myId);

const RESULTS = { won: 'Has guanyat', lost: 'Has perdut', drawn: 'Empat' };
const resultOf = ({ winner }) => (!winner ? 'drawn' : winner === myId ? 'won' : 'lost');

async function Matches(props, context) {
	const { $h, $theme, $onUpdated, $update } = context;
	const { profiles } = await profilesOf(context);
	const followed = new Set();

	// Whoever only looks plays with nobody.
	const followNewPeople = async () => {
		const newPeople = readOnly ? [] : othersIn(profiles.value).filter(person => !followed.has(person));
		newPeople.forEach(person => followed.add(person));
		await Promise.all(
			newPeople.map(async person => {
				const { ops } = await pairOf(context, keyOfPair(myId, person));
				opsWith.set(person, ops);
			}),
		);
		return newPeople.length > 0;
	};
	await followNewPeople();
	$onUpdated(async () => {
		if (await followNewPeople()) $update();
	});

	const row = ({ person, history }) => $h`
		<li key=${person}>
			<a href=${`/with/${person}/`} class="item-link item-content match">
				<div class="item-media">${avatarOf($h, profiles.value, person)}</div>
				<div class="item-inner">
					<div class="item-title">
						${nameOf(profiles.value, person)}
						${!isGoingOn(history) && $h`<div class="item-footer">${RESULTS[resultOf(history.now)]}</div>`}
					</div>
					<div class="item-after">${history.mine} – ${history.theirs}</div>
				</div>
			</a>
		</li>`;

	const group = (id, title, matches) =>
		matches.length > 0 &&
		$h`<div key=${id} id=${id}>
			<div class="block-title">${title}</div>
			<div class=${`list list-strong inset list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul>${matches.map(row)}</ul></div>
		</div>`;

	return () => {
		const matches = othersIn(profiles.value)
			.map(person => ({ person, history: historyWith(person) }))
			.filter(({ history }) => history.now)
			.sort((one, other) => lastPlayed(other.history) - lastPlayed(one.history));
		return $h`
		<div class="page" data-name="matches">
			<div class=${firstNavbarClass($theme)}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && !readOnly && $h`<div class="right"><a href="/new/" class="link icon-only" id="new-match" aria-label="Partida nova"><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			!readOnly &&
			$h`<div class="fab fab-right-bottom">
				<a href="/new/" id="new-match" aria-label="Partida nova"><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content">
				${group('requests', 'Volen jugar amb tu', matches.filter(({ history }) => isRequest(history)))}
				${group('my-turn', 'Et toca', matches.filter(({ history }) => isMyTurn(history) && !isRequest(history)))}
				${group('their-turn', 'Esperant', matches.filter(({ history }) => isGoingOn(history) && !isMyTurn(history)))}
				${group('over', 'Acabades', matches.filter(({ history }) => !isGoingOn(history)))}
				${matches.length === 0 &&
				$h`<div class="empty display-flex flex-direction-column align-items-center justify-content-center text-align-center" id="empty" key="empty">${$theme.ios ? $h`<i class="icon f7-icons">gamecontroller</i>` : $h`<i class="icon material-icons">sports_esports</i>`}${readOnly ? 'Aquí hi ha les partides de cadascú. Per jugar cal l’app.' : 'Encara no tens cap partida. Toca + per començar-ne una.'}</div>`}
			</div>
		</div>`;
	};
}

// ---- Choosing who to play with ----

async function ChoosePlayer(props, context) {
	const { $h, $f7router, $theme } = context;
	const { profiles } = await profilesOf(context);

	const choose = person => {
		$f7router.back();
		// In place of this popup, so that going back is to the first page.
		app.once('popupClosed', () => app.views.main.router.navigate(`/with/${person}/new/`));
	};

	const row = person => $h`
		<li key=${person}>
			<a href="#" class="item-link item-content person" @click.prevent=${() => choose(person)}>
				<div class="item-media">${avatarOf($h, profiles.value, person)}</div>
				<div class="item-inner">
					<div class="item-title">${nameOf(profiles.value, person)}
						${isGoingOn(historyWith(person)) && $h`<div class="item-footer">Ja teniu una partida</div>`}</div>
				</div>
			</a>
		</li>`;

	return () => {
		const people = othersIn(profiles.value);
		return $h`
		<div class="popup" id="choose-player">
			<div class="view"><div class="page">
				<div class=${navbarClass($theme)}>
					<div class="navbar-bg"></div>
					<div class="navbar-inner">
						<div class="left">
							<a href="#" class="link popup-close" aria-label="Cancel·la">
								<span class="if-not-md">Cancel·la</span>
								<i class="icon material-icons md-only">close</i>
							</a>
						</div>
						<div class="title">Amb qui?</div>
					</div>
				</div>
				<div class="page-content">
					${people.length > 0
						? $h`<div class=${`list list-strong-ios inset-ios list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul id="people">${people.map(row)}</ul></div>`
						: $h`<div class="empty display-flex flex-direction-column align-items-center justify-content-center text-align-center" id="nobody">${$theme.ios ? $h`<i class="icon f7-icons">person_2</i>` : $h`<i class="icon material-icons">group</i>`}Encara no hi ha ningú més. Comparteix l’eina amb qui vulguis jugar, i sortirà aquí quan l’obri.</div>`}
				</div>
			</div></div>
		</div>`;
	};
}

// ---- Playing with one of them ----

function statusOf(state, other, profiles) {
	if (!state) return 'Comences tu: toca una casella';
	if (!state.over) return state.next === myId ? 'Et toca' : `Li toca a ${nameOf(profiles, other)}`;
	if (!state.winner) return 'Empat';
	return state.winner === myId ? 'Has guanyat!' : `Ha guanyat ${nameOf(profiles, other)}`;
}

async function Match(props, context) {
	const { $h, $el, $ref, $theme, $onMounted, $onUpdated, $onBeforeUnmount } = context;
	const other = props.player;
	const { profiles } = await profilesOf(context);
	const { topicId } = await pairOf(context, keyOfPair(myId, other));
	const latest = () => historyWith(other).now;
	// Another match is only on this device until its first move, which is what
	// tells the other.
	const isStartingAnother = $ref(context.$f7route.path.endsWith('/new/'));
	const stateNow = () => (isStartingAnother.value && latest()?.over ? null : latest());
	const writing = $ref(false);

	// A second tap before the first is written would write it twice.
	const once = async work => {
		if (writing.value) return;
		writing.value = true;
		await work();
		writing.value = false;
	};
	const playAgain = () => (isStartingAnother.value = true);

	const emptyBoard = { board: Array(9).fill(null), line: null, lastCell: null };
	const play = async cell => {
		if (!stateNow()) {
			if (!(await introduceMyself()) || !(await startAfter(topicId, latest())) || !(await onceHere(stateNow))) return;
			isStartingAnother.value = false;
		}
		const state = stateNow();
		if (!state.over && state.next === myId && state.board[cell] === null) await write(topicId, 'move', { after: state.last.hash, cell });
	};

	const tapped = ({ target, clientX, clientY }) => {
		const box = target.getBoundingClientRect();
		const third = (at, from, size) => Math.min(2, Math.max(0, Math.floor(((at - from) / size) * 3)));
		const cell = third(clientY, box.top, box.height) * 3 + third(clientX, box.left, box.width);
		once(() => play(cell));
	};

	// The newest mark grows in: a loop runs only while it does, and the board
	// is still the rest of the time.
	const GROW_MS = 250;
	let growing = null;
	let drawnLast = stateNow()?.lastCell ?? null;
	const canvas = () => $el.value?.[0]?.querySelector('#board');
	function draw() {
		const state = stateNow() ?? emptyBoard;
		if (!canvas()) return;
		cancelAnimationFrame(growing);
		if (state.lastCell === drawnLast) return paint(canvas(), state, 1);
		drawnLast = state.lastCell;
		let began = null;
		const frame = now => {
			// From the first frame's own time: the clock may already be past it.
			began ??= now;
			const grown = Math.min(1, (now - began) / GROW_MS);
			paint(canvas(), state, grown);
			if (grown < 1) growing = requestAnimationFrame(frame);
		};
		growing = requestAnimationFrame(frame);
	}
	const dark = matchMedia('(prefers-color-scheme: dark)');
	const redraw = () => requestAnimationFrame(draw);
	const resized = new ResizeObserver(redraw);
	$onMounted(() => {
		resized.observe(canvas().parentElement);
		dark.addEventListener('change', redraw);
	});
	$onUpdated(draw);
	$onBeforeUnmount(() => {
		cancelAnimationFrame(growing);
		resized.disconnect();
		dark.removeEventListener('change', redraw);
	});

	const player = (person, won, isNext) => $h`
		<div class=${`player display-flex align-items-center ${isNext ? 'player-next' : ''}`} key=${person}>
			${avatarOf($h, profiles.value, person)}
			<div class="player-won">${won}</div>
		</div>`;

	return () => {
		const history = historyWith(other);
		const state = stateNow();
		return $h`
		<div class="page" data-name="match">
			<div class=${navbarClass($theme)}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label="Enrere"><i class="icon icon-back"></i></a></div>
					<div class="title" id="match-title">${nameOf(profiles.value, other)}</div>
				</div>
			</div>
			<div class="page-content">
				<div class="game display-flex flex-direction-column align-items-center">
					<div class="players display-flex">
						${player(myId, history.mine, state && !state.over && state.next === myId)}
						${player(other, history.theirs, state && !state.over && state.next !== myId)}
					</div>
					<div class="status text-align-center" id="status">${statusOf(state, other, profiles.value)}</div>
					<div class="board display-flex justify-content-center align-items-flex-start align-self-stretch"><canvas id="board" @click=${tapped}></canvas></div>
					${state?.over && $h`<a href="#" class=${`button button-fill button-round button-large ${writing.value ? 'disabled' : ''}`} id="again" @click.prevent=${playAgain}>Torna-hi</a>`}
				</div>
			</div>
		</div>`;
	};
}

// Framework7 measures how far a page scrolls only as it opens, when it may still
// be empty, and then iOS's large title never shrinks: without it, it does.
document.addEventListener('scroll', ({ target }) => delete target.f7ScrollableDistance, true);

const app = new Framework7({
	el: '#app',
	// The look chosen in the app, which it puts in the tool's address.
	theme: new URLSearchParams(location.search).get('theme') ?? 'auto',
	darkMode: 'auto',
	colors: { primary: '#c2410c' },
	dialog: { buttonOk: 'Desa', buttonCancel: 'Cancel·la' },
	routes: [
		{ path: '/', component: Matches },
		{ path: '/new/', popup: { component: ChoosePlayer } },
		{ path: '/with/:player/new/', component: Match },
		{ path: '/with/:player/', component: Match },
	],
});

// The first screen is in: the loading screen goes.
app.once('pageInit', () => document.getElementById('loading')?.remove());

// On opening, since only who has said who they are can be played with.
refreshMyProfile().then(offerToIntroduceMyself);

// Opened from its link on the web, where only looking is possible: a bar
// along the bottom of every page says so, as the app's own bars look, and
// tapping it offers the app.
if (readOnly) {
	const bar = document.createElement('div');
	bar.className = 'toolbar toolbar-bottom';
	bar.id = 'read-only';
	bar.innerHTML = `
		<div class="toolbar-inner justify-content-center">
			<a href="#" class="link">
				<i class="icon f7-icons if-not-md">eye</i>
				<i class="icon material-icons md-only">visibility</i>
				<span class="margin-left-half">Només de lectura</span>
			</a>
		</div>`;
	bar.querySelector('a').addEventListener('click', event => {
		event.preventDefault();
		offerApp();
	});
	// Before the pages: Framework7 makes room for it under each of them.
	app.views.main.el.prepend(bar);
}

// Where the person is (`showingRoute`) is not told: each page is of what they
// play with someone, and would mean another thing to who opens the link.
