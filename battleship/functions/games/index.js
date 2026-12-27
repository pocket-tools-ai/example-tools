// A function cannot import: `inOrder` is as in ui/lib/logs.js, `matchesOfPair` and
// `cheatersIn` as in ui/matches.js, what a fleet and a shot are as in ui/fleet.js, and
// `sha256` as in ui/sha256.js, but for the bytes: what is promised is all ASCII
// (a hexadecimal salt, numbers, `v` and `h`), and a function may have no TextEncoder.
function inOrder(logs) {
	const known = new Set(logs.flatMap(log => log.ops.map(op => op.hash)));
	const timeOf = new Map();
	const waiting = logs.map(({ ops }) => ({ ops, next: 0, last: -Infinity }));
	for (let moved = true; moved; ) {
		moved = false;
		for (const log of waiting) {
			while (log.next < log.ops.length) {
				const op = log.ops[log.next];
				const named = Object.values(op.payload).filter(value => known.has(value));
				if (named.some(hash => !timeOf.has(hash))) break;
				log.last = Math.max(op.timestamp, log.last + 1, ...named.map(hash => timeOf.get(hash) + 1));
				timeOf.set(op.hash, log.last);
				log.next++;
				moved = true;
			}
		}
	}
	return logs
		.flatMap(log => log.ops)
		.filter(op => timeOf.has(op.hash))
		.sort((a, b) => timeOf.get(a.hash) - timeOf.get(b.hash) || (a.hash < b.hash ? -1 : 1));
}

const opsOf = (ctx, topicId) => inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) })));

// The latest name each person gave, as ui/lib/profiles.js has it.
function namesFrom(ctx) {
	const names = new Map();
	for (const { author, payload } of opsOf(ctx, ctx.topic('profiles'))) names.set(author, payload.name.trim());
	return names;
}

// ---- sha256.js ----

const primes = Array.from({ length: 312 }, (_, number) => number).filter(number => {
	for (let divisor = 2; divisor * divisor <= number; divisor++) if (number % divisor === 0) return false;
	return number > 1;
});
const firstBitsAfterPoint = number => ((number - Math.floor(number)) * 2 ** 32) | 0;
const ROUND_CONSTANTS = primes.map(prime => firstBitsAfterPoint(Math.cbrt(prime)));
const INITIAL_STATE = primes.slice(0, 8).map(prime => firstBitsAfterPoint(Math.sqrt(prime)));

const rotated = (word, bits) => (word >>> bits) | (word << (32 - bits));

function paddedWords(text) {
	const bytes = [...text].map(letter => letter.charCodeAt(0));
	const padded = new DataView(new ArrayBuffer(Math.ceil((bytes.length + 9) / 64) * 64));
	bytes.forEach((byte, at) => padded.setUint8(at, byte));
	padded.setUint8(bytes.length, 0x80);
	padded.setUint32(padded.byteLength - 4, bytes.length * 8);
	return Array.from({ length: padded.byteLength / 4 }, (_, at) => padded.getInt32(at * 4));
}

function sha256(text) {
	const words = paddedWords(text);
	let state = INITIAL_STATE;
	for (let block = 0; block < words.length; block += 16) {
		const schedule = words.slice(block, block + 16);
		for (let at = 16; at < 64; at++) {
			const [early, late] = [schedule[at - 15], schedule[at - 2]];
			const mixedEarly = rotated(early, 7) ^ rotated(early, 18) ^ (early >>> 3);
			const mixedLate = rotated(late, 17) ^ rotated(late, 19) ^ (late >>> 10);
			schedule.push((schedule[at - 16] + mixedEarly + schedule[at - 7] + mixedLate) | 0);
		}
		let [a, b, c, d, e, f, g, h] = state;
		for (let round = 0; round < 64; round++) {
			const mixedE = rotated(e, 6) ^ rotated(e, 11) ^ rotated(e, 25);
			const chosen = (e & f) ^ (~e & g);
			const added = (h + mixedE + chosen + ROUND_CONSTANTS[round] + schedule[round]) | 0;
			const mixedA = rotated(a, 2) ^ rotated(a, 13) ^ rotated(a, 22);
			const majority = (a & b) ^ (a & c) ^ (b & c);
			[a, b, c, d, e, f, g, h] = [(added + mixedA + majority) | 0, a, b, c, (d + added) | 0, e, f, g];
		}
		const after = [a, b, c, d, e, f, g, h];
		state = state.map((word, at) => (word + after[at]) | 0);
	}
	return state.map(word => (word >>> 0).toString(16).padStart(8, '0')).join('');
}

// ---- fleet.js ----

const SIDE = 8;
const SHIP_LENGTHS = [4, 3, 3, 2];

const rowOf = cell => Math.floor(cell / SIDE);
const columnOf = cell => cell % SIDE;

const cellsAt = ({ cell, vertical }, length) => Array.from({ length }, (_, at) => cell + at * (vertical ? SIDE : 1));
const cellsOfShips = ships => ships.map((place, ship) => cellsAt(place, SHIP_LENGTHS[ship]));

const isInside = ({ cell, vertical }, length) => (vertical ? rowOf(cell) : columnOf(cell)) + length <= SIDE;
const areTouching = (one, other) => Math.abs(rowOf(one) - rowOf(other)) <= 1 && Math.abs(columnOf(one) - columnOf(other)) <= 1;

function fits(ships, ship, place) {
	if (!isInside(place, SHIP_LENGTHS[ship])) return false;
	const taken = cellsOfShips(ships).filter((_, other) => other !== ship).flat();
	return !cellsAt(place, SHIP_LENGTHS[ship]).some(cell => taken.some(other => areTouching(cell, other)));
}

const areWellPlaced = ships => ships.every((place, ship) => fits(ships, ship, place));

function resultOfShot(ships, earlierCells, cell) {
	const hitShip = cellsOfShips(ships).find(cells => cells.includes(cell));
	if (!hitShip) return 'water';
	return hitShip.every(other => other === cell || earlierCells.includes(other)) ? 'sunk' : 'hit';
}

const promiseOf = ({ ships, salt }) => sha256([salt, ...ships.map(({ cell, vertical }) => `${cell}${vertical ? 'v' : 'h'}`)].join(' '));

// ---- matches.js ----

const keyOfPair = (one, other) => [one, other].sort().join('-');

function cheatersIn({ fleetOf, shots, reveals }) {
	const isTrue = (author, { payload }) => {
		if (promiseOf(payload) !== fleetOf.get(author) || !areWellPlaced(payload.ships)) return false;
		const received = shots.filter(shot => shot.author !== author);
		const cells = received.map(({ cell }) => cell);
		return received.every(({ cell, result }, at) => result === resultOfShot(payload.ships, cells.slice(0, at), cell));
	};
	return [...reveals].filter(([author, reveal]) => !isTrue(author, reveal)).map(([author]) => author);
}

function matchesOfPair(ops, pair) {
	const following = new Map();
	for (const op of ops.filter(({ author }) => pair.includes(author))) {
		const key = `${op.type} ${op.payload.after ?? ''}`;
		following.set(key, [...(following.get(key) ?? []), op]);
	}
	const allAfter = (type, hash = '') => following.get(`${type} ${hash}`) ?? [];
	const firstAfter = (type, hash) => allAfter(type, hash)[0];
	const otherThan = player => pair.find(person => person !== player);

	const matches = [];
	let previousEnd;
	for (;;) {
		const starts = allAfter('start', previousEnd);
		const start = starts.find(({ hash }) => firstAfter('join', hash)) ?? starts[0];
		if (!start) return matches;
		const join = firstAfter('join', start.hash);
		const shots = [];
		let last = join ?? start;
		for (let shot = join && firstAfter('shoot', join.hash); shot; shot = firstAfter('shoot', last.hash)) {
			const answer = firstAfter('answer', shot.hash);
			shots.push({ hash: shot.hash, author: shot.author, cell: shot.payload.cell, result: answer?.payload.result });
			last = answer ?? shot;
			if (!answer) break;
		}

		const sunkBy = player => shots.filter(({ author, result }) => author === player && result === 'sunk').length;
		const sinker = pair.find(player => sunkBy(player) === SHIP_LENGTHS.length) ?? null;
		const reveals = new Map(sinker ? allAfter('reveal', last.hash).slice().reverse().map(op => [op.author, op]) : []);
		const match = {
			start,
			fleetOf: new Map([start, join].filter(Boolean).map(op => [op.author, op.payload.fleet])),
			shots,
			last,
			isOver: sinker !== null,
			next: ['start', 'shoot'].includes(last.type) ? otherThan(last.author) : last.author,
			reveals,
		};
		const cheaters = cheatersIn(match);
		const honest = pair.filter(player => !cheaters.includes(player));
		const fairWinner = honest.length === 2 ? sinker : (honest[0] ?? null);
		matches.push({
			...match,
			isChecked: pair.every(player => reveals.has(player)),
			winner: reveals.has(sinker) ? fairWinner : null,
		});
		if (!sinker) return matches;
		previousEnd = last.hash;
	}
}

// ---- The games ----

// Who won is known once the one who sank the other's fleet shows theirs; that
// both cheated is a draw.
function gameOf({ isOver, next, winner, isChecked }, me) {
	if (!isOver) return { over: false, my_turn: next === me };
	if (winner) return { over: true, result: winner === me ? 'won' : 'lost' };
	return isChecked ? { over: true, result: 'draw' } : { over: true };
}

// Of everyone who has said who they are, as the first page follows them.
export function call({ over }, ctx) {
	const me = ctx.me();
	const names = namesFrom(ctx);
	const games = [...names.keys()]
		.filter(person => person !== me)
		.flatMap(other =>
			matchesOfPair(opsOf(ctx, ctx.topic('pair', keyOfPair(me, other))), [me, other]).map(match => ({
				at: match.last.timestamp,
				game: { id: match.start.hash, with: names.get(other), ...gameOf(match, me) },
			})),
		);
	return {
		games: games
			.sort((one, other) => other.at - one.at)
			.map(({ game }) => game)
			.filter(game => over === undefined || game.over === over),
	};
}
