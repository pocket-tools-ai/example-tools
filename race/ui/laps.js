// The laps that are kept: of each person, those that were their best on a
// circuit when they did them, with the way they went, which is their ghost.
import { me, readOnly, topic } from './__api.js';
import { topicStores } from './lib/logs.js';
import { write } from './lib/screens.js';

// What the rule of `add-lap` counts with too.
const MS_BETWEEN_POINTS = 250;
// The most that the schema of `add-lap` takes: slower is someone who left the phone.
const SLOWEST_LAP_KEPT_MS = 300_000;

const myId = await me();
export const lapsTopic = await topic('laps');

/** `Map` from the id of each circuit to the best lap of each person there, the fastest first. */
function bestLapsFrom(ops) {
	const byCircuit = new Map();
	for (const { author, type, payload } of ops) {
		if (type !== 'add-lap') continue;
		const { circuit, ...lap } = payload;
		const bestOfEach = byCircuit.get(circuit) ?? byCircuit.set(circuit, new Map()).get(circuit);
		if (lap.time < (bestOfEach.get(author)?.time ?? Infinity)) bestOfEach.set(author, { ...lap, person: author });
	}
	return new Map([...byCircuit].map(([circuit, bestOfEach]) => [circuit, [...bestOfEach.values()].sort((one, other) => one.time - other.time)]));
}

export const bestLapsOf = topicStores('laps', { bestLaps: bestLapsFrom });

export const leaderboardOf = (bestLaps, circuit) => bestLaps.get(circuit.id) ?? [];
export const myBestLap = (bestLaps, circuit) => leaderboardOf(bestLaps, circuit).find(({ person }) => person === myId);

// ---- Keeping one ----

// Of a write that failed, for the person to try again or to go with a better one.
const unsavedLaps = new Map();
export const unsavedLapOn = circuit => unsavedLaps.get(circuit.id);

/** Resolves once it is known whether it was kept, if it was worth keeping. */
export async function keepLapIfBest(bestLaps, circuit, lap) {
	const unsaved = unsavedLapOn(circuit);
	const best = unsaved?.time < lap.time ? unsaved : lap;
	if (readOnly || best.time > SLOWEST_LAP_KEPT_MS || best.time >= (myBestLap(bestLaps, circuit)?.time ?? Infinity)) return;
	unsavedLaps.delete(circuit.id);
	if (await write(lapsTopic, 'add-lap', { circuit: circuit.id, time: best.time, path: best.path })) return;
	if (!(unsavedLapOn(circuit)?.time < best.time)) unsavedLaps.set(circuit.id, best);
}

// ---- The way a lap went ----

// One point every quarter of a second, as three whole numbers: centimetres
// along the lap, centimetres from the middle and thousandths of a radian.
export function followPath(path, { distance, offset, angle }, msSinceLapStart) {
	while (path.length / 3 <= msSinceLapStart / MS_BETWEEN_POINTS) path.push(Math.round(distance * 100), Math.round(offset * 100), Math.round(angle * 1000));
}

/** Where a car that went that way was then, or `null` once it had done the lap. */
export function placeOnPath(path, ms) {
	const pointsGone = Math.max(0, ms / MS_BETWEEN_POINTS);
	const first = Math.floor(pointsGone) * 3;
	if (first + 3 >= path.length) return null;
	const [distance, offset, angle] = [0, 1, 2].map(part => path[first + part] + (path[first + 3 + part] - path[first + part]) * (pointsGone % 1));
	return { distance: distance / 100, offset: offset / 100, angle: angle / 1000 };
}
