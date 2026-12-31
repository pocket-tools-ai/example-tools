import { createOperation, me, topic, translate } from './__api.js';
import { topicStores } from './lib/logs.js';
import { confirmDestructive, escaped, sayItWasNotSaved, write } from './lib/screens.js';

export const boardsTopic = await topic('boards');
const myId = await me();

/** Every board, the newest first: `{ hash, isMine, name, strokes, myActions }`, the last being what this person can still undo. */
export function boardsFrom(ops) {
	const undone = new Set(ops.filter(({ type }) => type === 'undo').map(({ payload }) => payload.action));
	const standing = ops.filter(({ hash }) => !undone.has(hash));
	// Whatever the order: a list of hashes does not put an erasure after its strokes.
	const erased = new Set(standing.filter(({ type }) => type === 'erase-strokes').flatMap(({ payload }) => payload.strokes));
	const byHash = new Map();
	for (const { hash, author, type, payload } of standing) {
		if (type === 'add-board') byHash.set(hash, { hash, isMine: author === myId, name: '', strokes: [], myActions: [] });
		if (type === 'remove-board') byHash.delete(payload.board);
		const board = byHash.get(payload.board);
		if (!board || erased.has(hash)) continue;
		if (type === 'rename-board') Object.assign(board, { name: payload.name.trim(), lastRename: hash });
		if (type === 'add-stroke') board.strokes.push({ hash, ...payload });
		if (author === myId && (type === 'add-stroke' || type === 'erase-strokes')) board.myActions.push(hash);
	}
	return [...byHash.values()].reverse();
}

export const boardOpsOf = topicStores('boards', { ops: ops => ops });

export const titleOf = ({ name }) => name || translate('unnamed');

// ---- What this person draws shows before it comes back through the topic ----

// A line that went away as the finger lifts, even for a moment, would blink. So
// what is being written counts as an operation already, until the topic has it
// or it fails.
let notBackYet = [];
let allWritten = Promise.resolve();
let written = 0;

export function withNotBackYet(ops) {
	if (notBackYet.length === 0) return ops;
	const known = new Set(ops.map(({ hash }) => hash));
	notBackYet = notBackYet.filter(({ hash }) => !known.has(hash));
	return [...ops, ...notBackYet];
}

function writeShowingIt(type, payload, redraw) {
	const op = { hash: `being-written-${++written}`, author: myId, type, payload };
	notBackYet.push(op);
	redraw();
	const writing = createOperation(boardsTopic, type, payload).then(
		hash => {
			op.hash = hash;
			redraw();
		},
		error => {
			notBackYet = notBackYet.filter(other => other !== op);
			sayItWasNotSaved(error);
			redraw();
		},
	);
	allWritten = Promise.all([allWritten, writing]);
}

export const addStroke = (board, stroke, redraw) => writeShowingIt('add-stroke', { board, ...stroke }, redraw);

const MOST_ERASED_AT_ONCE = 500;

export async function eraseStrokes(board, findStrokes, redraw) {
	// Only what is written has a hash to be named by.
	await allWritten;
	const strokes = findStrokes().map(({ hash }) => hash);
	for (let from = 0; from < strokes.length; from += MOST_ERASED_AT_ONCE)
		writeShowingIt('erase-strokes', { board, strokes: strokes.slice(from, from + MOST_ERASED_AT_ONCE) }, redraw);
}

/** Two quick taps undo two things: the second waits for the first. */
export async function undoLast(findBoard, redraw) {
	await allWritten;
	const action = findBoard()?.myActions.at(-1);
	if (action) writeShowingIt('undo', { action }, redraw);
}

// ---- The board itself ----

export function askForName(app, board, typed = board.name) {
	const rename = async text => {
		const name = text.trim();
		if (!name || name === board.name) return;
		// Naming the one it follows keeps it after that, whatever the clocks say.
		const after = board.lastRename && { after: board.lastRename };
		if (!(await write(boardsTopic, 'rename-board', { board: board.hash, name, ...after }))) askForName(app, board, name);
	};
	const dialog = app.dialog.prompt('', translate('whiteboard_name'), rename);
	const input = dialog.el.querySelector('input');
	Object.assign(input, { value: typed, maxLength: 60 });
}

export const askToRemove = (board, onRemoved) =>
	confirmDestructive({
		title: translate('remove_whiteboard_title'),
		text: translate('goes_for_everyone', { what: escaped(titleOf(board)) }),
		action: translate('remove'),
		onConfirm: async () => {
			if (await write(boardsTopic, 'remove-board', { board: board.hash })) onRemoved();
		},
	});
