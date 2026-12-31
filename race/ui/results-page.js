import { me, translate } from './__api.js';
import { bestLapsOf, keepLapIfBest, myBestLap, unsavedLapOn } from './laps.js';
import { avatarOf, nameOf, profilesOf } from './lib/profiles.js';
import { emptyScreen, navbarClass } from './lib/screens.js';
import { beginRace, endRace, raceNow, standingsOf } from './race.js';
import { placeText, timeText } from './times.js';

const myId = await me();
const LOOK_AGAIN_EVERY_MS = 500;

export async function Results(props, context) {
	const { $h, $f7router, $ref, $update, $onMounted, $onBeforeUnmount } = context;
	const { bestLaps } = await bestLapsOf(context);
	const { profiles } = await profilesOf(context);
	const race = raceNow();
	const isSaving = $ref(false);

	// Those still racing go on telling how they do.
	let lookingAgain;
	$onMounted(() => (lookingAgain = setInterval($update, LOOK_AGAIN_EVERY_MS)));
	$onBeforeUnmount(() => {
		clearInterval(lookingAgain);
		endRace(race);
	});

	const raceAgain = () => {
		if (race.others.length > 0) return $f7router.navigate(`/room/${race.racers[0]}/${race.circuit.id}/`, { reloadCurrent: true });
		beginRace({ circuit: race.circuit });
		$f7router.navigate('/race/', { reloadCurrent: true, transition: 'f7-fade' });
	};

	const saveAgain = async () => {
		if (isSaving.value) return;
		isSaving.value = true;
		await keepLapIfBest(bestLaps.value, race.circuit, unsavedLapOn(race.circuit));
		isSaving.value = false;
	};

	const howItEnded = ({ finishedIn, hasGone }) => {
		if (finishedIn !== null) return timeText(finishedIn);
		return hasGone ? translate('has_left') : translate('still_racing');
	};

	const racer = (standing, index) => $h`
		<li key=${standing.person}>
			<div class="item-content">
				<div class="item-media"><span class="rank">${index + 1}</span>${avatarOf($h, profiles.value, standing.person)}</div>
				<div class="item-inner">
					<div class="item-title">${standing.person === myId ? $h`<b>${translate('you')}</b>` : nameOf(profiles.value, standing.person)}</div>
					<div class="item-after">${howItEnded(standing)}</div>
				</div>
			</div>
		</li>`;

	const lapRow = ({ time }, index, laps) => {
		const isFastest = laps.every(other => other.time >= time);
		return $h`
			<li key=${index}>
				<div class="item-content"><div class="item-inner">
					<div class="item-title">${translate('lap_number', { number: index + 1 })}</div>
					<div class="item-after">${isFastest ? $h`<b>${timeText(time)}</b>` : timeText(time)}</div>
				</div></div>
			</li>`;
	};

	const verdict = () => {
		const fastest = Math.min(...race.laps.map(({ time }) => time));
		const record = myBestLap(bestLaps.value, race.circuit)?.time;
		if (record === fastest) return translate('new_best_lap', { time: timeText(record) });
		return record && translate('best_lap_here', { time: timeText(record) });
	};

	const results = () => {
		const standings = standingsOf(race);
		const isAlone = standings.length === 1;
		const unsaved = unsavedLapOn(race.circuit);
		return $h`
			<div key="results">
				<div class="block text-align-center">
					<div class="result" id="result">${isAlone ? timeText(race.finishedIn) : placeText(standings.findIndex(({ person }) => person === myId) + 1)}</div>
					<div id="verdict">${verdict()}</div>
					${unsaved && $h`<a href="#" class=${`button button-tonal button-large button-round margin-top ${isSaving.value ? 'disabled' : ''}`} id="save-again" key="save-again" @click.prevent=${saveAgain}>${translate('save_lap_again', { time: timeText(unsaved.time) })}</a>`}
					<a href="#" class="button button-fill button-large button-round margin-top" id="race-again" key="race-again" @click.prevent=${raceAgain}>${translate('play_again')}</a>
				</div>
				${!isAlone &&
				$h`<div key="standings">
					<div class="block-title">${translate('leaderboard')}</div>
					<div class="list list-strong inset list-dividers-ios"><ul id="standings">${standings.map(racer)}</ul></div>
				</div>`}
				<div class="block-title">${translate('your_laps')}</div>
				<div class="list list-strong inset list-dividers-ios"><ul id="laps">${race.laps.map(lapRow)}</ul></div>
			</div>`;
	};

	return () => $h`
		<div class="page" data-name="results">
			<div class=${navbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${race?.circuit.name ?? translate('results')}</div>
				</div>
			</div>
			<div class="page-content">
				${race ? results() : emptyScreen($h, { id: 'no-race', iosIcon: 'flag', mdIcon: 'flag', text: translate('race_over') })}
			</div>
		</div>`;
}
