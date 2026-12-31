import { manifest, me, readOnly, topic, translate } from './__api.js';
import { paint } from './board.js';
import { topicStores } from './lib/logs.js';
import { avatarOf, introduceMyself, nameOf, offerToIntroduceMyself, profilesOf, refreshMyProfile } from './lib/profiles.js';
import { emptyScreen, firstNavbarClass, navbarClass, startApp, write } from './lib/screens.js';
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

// What was just written comes back through the log a moment later.
async function onceHere(find) {
	for (let tries = 0; tries < 100 && !find(); tries++) await new Promise(resolve => setTimeout(resolve, 50));
	return find();
}

const startAfter = (topicId, previous) => write(topicId, 'start', previous ? { after: previous.last.hash } : {});

// ---- The matches, those waiting for this person first ----

const lastPlayed = ({ now }) => now?.last.timestamp ?? 0;
const othersIn = profiles => [...profiles.keys()].filter(person => person !== myId);

const RESULTS = { won: translate('you_won'), lost: translate('you_lost'), drawn: translate('draw') };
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
			<div class=${firstNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && $h`<div class="right"><a href="/new/" class="link icon-only" id="new-match" aria-label=${translate('new_match')}><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			$h`<div class="fab fab-right-bottom">
				<a href="/new/" id="new-match" aria-label=${translate('new_match')}><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content">
				${group('requests', translate('want_to_play'), matches.filter(({ history }) => isRequest(history)))}
				${group('my-turn', translate('your_turn'), matches.filter(({ history }) => isMyTurn(history) && !isRequest(history)))}
				${group('their-turn', translate('waiting'), matches.filter(({ history }) => isGoingOn(history) && !isMyTurn(history)))}
				${group('over', translate('finished'), matches.filter(({ history }) => !isGoingOn(history)))}
				${matches.length === 0 &&
				emptyScreen($h, { id: 'empty', iosIcon: 'gamecontroller', mdIcon: 'sports_esports', text: readOnly ? translate('matches_need_the_app') : translate('no_matches') })}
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
						${isGoingOn(historyWith(person)) && $h`<div class="item-footer">${translate('you_have_a_match')}</div>`}</div>
				</div>
			</a>
		</li>`;

	return () => {
		const people = othersIn(profiles.value);
		return $h`
		<div class="popup" id="choose-player">
			<div class="view"><div class="page">
				<div class=${navbarClass}>
					<div class="navbar-bg"></div>
					<div class="navbar-inner">
						<div class="left">
							<a href="#" class="link popup-close" aria-label=${translate('cancel')}>
								<span class="if-not-md">${translate('cancel')}</span>
								<i class="icon material-icons md-only">close</i>
							</a>
						</div>
						<div class="title">${translate('with_whom')}</div>
					</div>
				</div>
				<div class="page-content">
					${people.length > 0
						? $h`<div class=${`list list-strong-ios inset-ios list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul id="people">${people.map(row)}</ul></div>`
						: emptyScreen($h, { id: 'nobody', iosIcon: 'person_2', mdIcon: 'group', text: translate('nobody_to_play_with') })}
				</div>
			</div></div>
		</div>`;
	};
}

// ---- Playing with one of them ----

function statusOf(state, other, profiles) {
	if (!state) return translate('you_start');
	if (!state.over) return state.next === myId ? translate('your_turn') : translate('their_turn', { name: nameOf(profiles, other) });
	if (!state.winner) return translate('draw');
	return state.winner === myId ? translate('you_won_now') : translate('someone_won', { name: nameOf(profiles, other) });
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
			<div class=${navbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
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
					${state?.over && $h`<a href="#" class=${`button button-fill button-round button-large ${writing.value ? 'disabled' : ''}`} id="again" @click.prevent=${playAgain}>${translate('play_again')}</a>`}
				</div>
			</div>
		</div>`;
	};
}

const app = startApp({
	routesMeanTheSameToAll: false,
	colors: { primary: '#c2410c' },
	routes: [
		{ path: '/', component: Matches },
		{ path: '/new/', popup: { component: ChoosePlayer } },
		{ path: '/with/:player/new/', component: Match },
		{ path: '/with/:player/', component: Match },
	],
});

// On opening, since only who has said who they are can be played with.
refreshMyProfile().then(offerToIntroduceMyself);
