// A function cannot import: `inOrder` is as in ui/lib/logs.js, and what the
// boards are as boardsFrom has it in ui/boards.js.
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

function boardsFrom(ctx) {
	const topicId = ctx.topic('boards');
	const ops = inOrder(ctx.allLogsForTopic(topicId).map(log => ({ ops: ctx.getLog(topicId, log.logId, 0, log.length) })));
	const undone = new Set(ops.filter(({ type }) => type === 'undo').map(({ payload }) => payload.action));
	const standing = ops.filter(({ hash }) => !undone.has(hash));
	const erased = new Set(standing.filter(({ type }) => type === 'erase-strokes').flatMap(({ payload }) => payload.strokes));
	const byHash = new Map();
	for (const { hash, type, payload } of standing) {
		if (type === 'add-board') byHash.set(hash, { id: hash, name: '', strokes: [] });
		if (type === 'remove-board') byHash.delete(payload.board);
		const board = byHash.get(payload.board);
		if (!board || erased.has(hash)) continue;
		if (type === 'rename-board') Object.assign(board, { name: payload.name.trim(), lastRename: hash });
		if (type === 'add-stroke') board.strokes.push(payload);
	}
	return { topicId, byHash };
}

const known = ({ id, name, strokes }) => ({ id, name, strokes: strokes.length });

// ---- The picture: as `preview` in ui/app.js draws it, with ui/strokes.js, in the light colours of ui/style.css ----

const COLORS = { ink: '#1c1917', grey: '#868e96', red: '#e03131', orange: '#f08c00', green: '#2f9e44', blue: '#1c7ed6', purple: '#7048e8', pink: '#e64980' };
// A dot alone would fill the picture.
const SMALLEST_SEEN = 1500;

const distanceBetween = ([x, y], [otherX, otherY]) => Math.hypot(otherX - x, otherY - y);

function directionAt(points, index) {
	const [before, after] = [points[Math.max(0, index - 1)], points[Math.min(points.length - 1, index + 1)]];
	const length = distanceBetween(before, after) || 1;
	return [(after[0] - before[0]) / length, (after[1] - before[1]) / length];
}

function curvesThrough(points) {
	return points.slice(1).map((to, index) => {
		const from = points[index];
		const third = distanceBetween(from, to) / 3;
		const [leaving, arriving] = [directionAt(points, index), directionAt(points, index + 1)];
		const controls = [from[0] + leaving[0] * third, from[1] + leaving[1] * third, to[0] - arriving[0] * third, to[1] - arriving[1] * third];
		return `C${[...controls.map(Math.round), to[0], to[1]].join(' ')}`;
	});
}

const startAt = ([x, y]) => `M${x} ${y}`;

function linesOf({ points, width }) {
	const widthAt = ([, , pressure = 50]) => width * (0.4 + (1.2 * pressure) / 100);
	if (points.length === 1) return [{ path: `${startAt(points[0])}l1 0`, width: widthAt(points[0]) }];
	const curves = curvesThrough(points);
	if (points[0].length === 2) return [{ path: startAt(points[0]) + curves.join(''), width }];
	return curves.map((curve, index) => ({ path: startAt(points[index]) + curve, width: widthAt(points[index + 1]) }));
}

function boundsOf(strokes) {
	if (strokes.length === 0) return { left: 0, top: 0, width: 0, height: 0 };
	let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
	for (const { points, width } of strokes) {
		for (const [x, y] of points) {
			left = Math.min(left, x - width);
			top = Math.min(top, y - width);
			right = Math.max(right, x + width);
			bottom = Math.max(bottom, y + width);
		}
	}
	return { left, top, width: right - left, height: bottom - top };
}

function pictureOf(strokes) {
	const { left, top, width, height } = boundsOf(strokes);
	const [wide, tall] = [width, height].map(length => Math.max(length, SMALLEST_SEEN));
	const seen = [left - (wide - width) / 2, top - (tall - height) / 2, wide, tall].map(Math.round);
	const paths = strokes.flatMap(stroke =>
		linesOf(stroke).map(({ path, width }) => `<path d="${path}" stroke="${COLORS[stroke.color] ?? COLORS.ink}" stroke-width="${Math.round(width)}"/>`),
	);
	const [x, y, w, h] = seen;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${seen.join(' ')}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g></svg>`;
}

export function call({ id }, ctx) {
	const board = boardsFrom(ctx).byHash.get(id);
	return board ? { drawing: { ...known(board), image: pictureOf(board.strokes) } } : {};
}
