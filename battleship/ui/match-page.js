import { me, translate } from './__api.js';
import { boardOf } from './board.js';
import { cellsOfShips, SHIP_LENGTHS, sunkShipsFrom } from './fleet.js';
import { avatarOf, introduceMyself, nameOf, profilesOf } from './lib/profiles.js';
import { navbarClass } from './lib/screens.js';
import { canShoot, followMatchesWith, historyWith, isGoingOn, isMyTurn, isRequest, playWith, redrawWithMatches, shootAt } from './my-matches.js';
import { myFleet } from './my-fleets.js';
import { PlaceShips } from './place-ships.js';

const myId = await me();

const RESULTS = { water: translate('water'), hit: translate('hit'), sunk: translate('sunk') };

export function resultText({ winner, cheaters }, theirName) {
	if (winner === myId) return translate('you_won');
	if (winner) return translate('someone_won', { name: theirName });
	return cheaters.length === 2 ? translate('nobody_won') : translate('winner_to_be_checked');
}

function lastResultText({ winner, cheaters }, theirName) {
	if (winner === myId) return translate('you_won_last');
	if (winner) return translate('someone_won_last', { name: theirName });
	return cheaters.length === 2 ? translate('nobody_won_last') : translate('last_to_be_checked');
}

function statusOf(match, theirName) {
	if (!match) return { title: translate('place_your_ships') };
	if (match.isOver) return { title: resultText(match, theirName), more: honestyText(match, theirName) };
	if (isRequest(match)) return { title: translate('wants_to_play', { name: theirName }) };
	if (!match.isJoined) return { title: translate('waiting_for', { name: theirName }), more: translate('first_shot_is_theirs') };
	if (!myFleet(match.fleetOf.get(myId))) return { title: translate('your_ships_missing'), more: translate('open_where_placed') };
	if (!canShoot(match)) return { title: translate('waiting_for', { name: theirName }), more: translate('result_when_they_open') };
	return { title: translate('choose_where_to_shoot'), more: match.shots.length > 0 ? lastShotsText(match) : translate('you_start') };
}

function lastShotsText({ shots }) {
	const mine = shots.findLast(({ author }) => author === myId);
	const theirs = shots.findLast(({ author }) => author !== myId);
	return [mine && translate('your_shot', { result: RESULTS[mine.result] }), theirs && translate('their_shot', { result: RESULTS[theirs.result] })].filter(Boolean).join(' · ');
}

function honestyText({ cheaters, isChecked }, theirName) {
	if (cheaters.length === 2) return translate('both_cheated');
	if (cheaters.length === 1) return cheaters[0] === myId ? translate('you_cheated') : translate('they_cheated');
	return isChecked ? translate('nobody_cheated') : translate('ships_shown_later', { name: theirName });
}

const shotsOf = (match, player) => match.shots.filter(({ author }) => author === player);
const marksOf = shots => new Map(shots.map(({ cell, result }) => [cell, result ?? 'waiting']));

function shipsDrawn(ships, shots) {
	const hits = shots.filter(({ result }) => result !== 'water').map(({ cell }) => cell);
	return cellsOfShips(ships).map(cells => ({ cells, isSunk: cells.every(cell => hits.includes(cell)) }));
}

/** What this person can see of the other's: those sunk, and all once revealed. */
function theirShips(match, other) {
	const shots = shotsOf(match, myId);
	const reveal = match.reveals.get(other);
	return reveal ? shipsDrawn(reveal.payload.ships, shots) : sunkShipsFrom(shots).map(cells => ({ cells, isSunk: true }));
}

/** How long each of the other's ships is, and whether it is sunk. */
function theirShipsLeft(match) {
	const sunkLengths = sunkShipsFrom(shotsOf(match, myId)).map(({ length }) => length);
	return SHIP_LENGTHS.map(length => {
		const at = sunkLengths.indexOf(length);
		if (at !== -1) sunkLengths.splice(at, 1);
		return { length, isSunk: at !== -1 };
	});
}

export async function Match(props, context) {
	const { $h, $ref } = context;
	const other = props.player;
	const { profiles } = await profilesOf(context);
	await followMatchesWith(other);
	redrawWithMatches(context);

	// Another match is only on this device until the ships are placed, which is
	// what tells the other.
	const isStartingAnother = $ref(context.$f7route.path.endsWith('/new/') && !isGoingOn(historyWith(other).now));
	const matchNow = () => {
		const { now } = historyWith(other);
		return isStartingAnother.value && now?.isOver ? null : now;
	};
	const playAgain = () => (isStartingAnother.value = true);
	const play = async ships => {
		if ((await introduceMyself()) && (await playWith(other, ships))) isStartingAnother.value = false;
	};

	const aim = $ref(null);
	const isShooting = $ref(false);
	const aimAt = ({ target }) => {
		const cell = Number(target.closest('.cell')?.dataset.cell ?? NaN);
		const match = matchNow();
		if (Number.isNaN(cell) || !canShoot(match) || shotsOf(match, myId).some(shot => shot.cell === cell)) return;
		aim.value = cell;
	};
	const shoot = async () => {
		// A second tap before the first is written would shoot twice.
		if (isShooting.value || aim.value === null || !canShoot(matchNow())) return;
		isShooting.value = true;
		if (await shootAt(other, aim.value)) aim.value = null;
		isShooting.value = false;
	};

	const player = (person, won, isNext) => $h`
		<div class=${`player display-flex align-items-center ${isNext ? 'player-next' : ''}`} key=${person}>
			${avatarOf($h, profiles.value, person)}
			<div class="player-won">${won}</div>
		</div>`;

	const shipLeft = ({ length, isSunk }, ship) => $h`
		<span key=${`left-${ship}`} class=${`ship-left ${isSunk ? 'ship-left-sunk' : ''}`} style=${{ width: `${length * 14}px` }}></span>`;

	const boards = match => {
		const [mine, theirs] = [shotsOf(match, myId), shotsOf(match, other)];
		const marks = marksOf(mine);
		if (aim.value !== null && canShoot(match)) marks.set(aim.value, 'aim');
		const myShips = match.reveals.get(myId)?.payload.ships ?? myFleet(match.fleetOf.get(myId))?.ships ?? [];
		const left = theirShipsLeft(match);
		return $h`
		<div class="game display-flex flex-direction-column align-items-center" key="boards">
			<div class="board" @click=${aimAt}>
				${boardOf($h, { id: 'their-sea', label: translate('their_sea'), isTarget: true, ships: theirShips(match, other), marks, newest: mine.findLast(({ result }) => result)?.cell })}
			</div>
			<div class="display-flex align-self-stretch align-items-flex-end below">
				<div class="my-board">${boardOf($h, { id: 'my-sea', label: translate('your_ships'), ships: shipsDrawn(myShips, theirs), marks: marksOf(theirs), newest: theirs.at(-1)?.cell })}</div>
				<div class="shooting">
					<div class="quiet">${translate('they_have_left')}</div>
					<div class="display-flex flex-wrap ships-left margin-top-half margin-bottom" role="img" aria-label=${translate('ships_they_have_left', { count: left.filter(({ isSunk }) => !isSunk).length })}>${left.map(shipLeft)}</div>
					${match.isOver
						? $h`<a href="#" key="again" class="button button-fill button-round button-large" id="again" @click.prevent=${playAgain}>${translate('play_again')}</a>`
						: $h`<a href="#" key="shoot" class=${`button button-fill button-round button-large ${aim.value === null || isShooting.value || !canShoot(match) ? 'disabled' : ''}`} id="shoot" @click.prevent=${shoot}>${translate('shoot')}</a>`}
				</div>
			</div>
		</div>`;
	};

	return () => {
		const { now, previous, mine, theirs } = historyWith(other);
		const match = matchNow();
		const isPlacing = !match || isRequest(match);
		const theirName = nameOf(profiles.value, other);
		const { title, more } = statusOf(match, theirName);
		// Whoever plays again at once would leave the other without knowing how it ended.
		const lastResult = now && isRequest(now) && previous && `${lastResultText(previous, theirName)} `;
		return $h`
		<div class="page" data-name="match">
			<div class=${navbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title" id="match-title">${theirName}</div>
				</div>
			</div>
			<div class="page-content">
				<div class="play-area display-flex flex-direction-column align-items-center">
					<div class="players display-flex">
						${player(myId, mine, isMyTurn(match) || !match)}
						${player(other, theirs, isGoingOn(match) && !isMyTurn(match))}
					</div>
					<div class="text-align-center">
						<div class="status" id="status">${title}</div>
						<div class="quiet" id="status-more">${isPlacing ? `${lastResult || ''}${translate('drag_your_ships')}` : more}</div>
					</div>
					${isPlacing ? $h`<div class="game display-flex flex-direction-column" key="placing"><${PlaceShips} play=${play} /></div>` : boards(match)}
				</div>
			</div>
		</div>`;
	};
}
