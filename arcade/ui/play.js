import { me, readOnly, translate } from './__api.js';
import { jump, newGame, step, STEP_SECONDS } from './flock.js';
import { animate, celebrate, newScene, paint } from './scene.js';
import { bestPointsOf, ofThisWeek, publishScore, scoresOf } from './scores.js';
import { allowSound, bleatSound, isSoundOn, jumpSound, landingSound, missSound, stopSound, turnSound } from './sound.js';

const myId = await me();

// Long enough to see how it ended, and not to tap by accident what comes then.
const END_SHOWN_AFTER_MS = 900;
// After a pause, the game goes on from where it was.
const LONGEST_FRAME_SECONDS = 0.1;

export async function Play(props, context) {
	const { $h, $el, $ref, $theme, $onMounted, $onBeforeUnmount } = context;
	const { scores } = await scoresOf(context);

	const myRecord = () => bestPointsOf(scores.value, myId);
	const myBestThisWeek = () => bestPointsOf(ofThisWeek(scores.value), myId);

	// What changes every frame is in these two, and what the page shows in `$ref`s.
	let game = newGame();
	let scene = newScene();
	const points = $ref(0);
	const isPaused = $ref(false);
	const result = $ref(null);
	const hasSound = $ref(isSoundOn());

	// ---- Keeping the score ----

	// Of a write that failed, for the person to try again or to go with the next.
	const unsavedPoints = $ref(0);
	const keepIfBest = async newPoints => {
		const best = Math.max(newPoints, unsavedPoints.value);
		if (readOnly || best <= myBestThisWeek()) return;
		unsavedPoints.value = 0;
		if (!(await publishScore(best))) unsavedPoints.value = Math.max(best, unsavedPoints.value);
	};

	const verdictOf = newPoints => {
		if (newPoints === 0) return translate('when_to_jump');
		if (readOnly) return '';
		if (newPoints > myRecord()) return translate('new_record');
		if (newPoints > myBestThisWeek()) return translate('best_this_week');
		return translate('your_record_is', { points: myRecord() });
	};

	let endShown;
	let isScoreKept = false;
	const endGame = () => {
		if (isScoreKept) return;
		isScoreKept = true;
		result.value = { points: game.points, isRecord: !readOnly && game.points > myRecord(), verdict: verdictOf(game.points) };
		keepIfBest(game.points);
	};

	const playAgain = () => {
		game = newGame();
		scene = newScene();
		points.value = 0;
		result.value = null;
		isScoreKept = false;
	};

	// ---- The loop ----

	const show = event => {
		celebrate(scene, game, event);
		if (event.type === 'landed') {
			points.value = game.points;
			return landingSound(event);
		}
		if (event.type === 'woke') bleatSound();
		else missSound();
		endShown = setTimeout(endGame, END_SHOWN_AFTER_MS);
	};

	const canvas = () => $el.value?.[0]?.querySelector('#scene');
	let running;
	let lastFrameAt = performance.now();
	let secondsToPlay = 0;
	const frame = now => {
		running = requestAnimationFrame(frame);
		const seconds = Math.min(LONGEST_FRAME_SECONDS, Math.max(0, now - lastFrameAt) / 1000);
		lastFrameAt = now;
		if (!isPaused.value) {
			// In steps that always last the same, so it plays alike on every screen.
			for (secondsToPlay += seconds; secondsToPlay >= STEP_SECONDS; secondsToPlay -= STEP_SECONDS) {
				const event = step(game);
				if (event) show(event);
			}
			animate(scene, game, seconds);
		}
		if (canvas()) paint(canvas(), scene, game);
	};

	const tapped = () => {
		allowSound();
		if (isPaused.value) isPaused.value = false;
		else if (jump(game)) jumpSound();
	};

	const pauseIfHidden = () => {
		if (!document.hidden) return;
		stopSound();
		if (!game.isOver) isPaused.value = true;
	};

	$onMounted(() => {
		document.addEventListener('visibilitychange', pauseIfHidden);
		running = requestAnimationFrame(frame);
	});
	$onBeforeUnmount(() => {
		document.removeEventListener('visibilitychange', pauseIfHidden);
		cancelAnimationFrame(running);
		clearTimeout(endShown);
		stopSound();
		// Leaving halfway loses nothing.
		endGame();
	});

	const switchSound = () => {
		hasSound.value = !hasSound.value;
		turnSound(hasSound.value);
	};

	const icon = (iosIcon, mdIcon) => ($theme.ios ? $h`<i class="icon f7-icons">${iosIcon}</i>` : $h`<i class="icon material-icons">${mdIcon}</i>`);

	const end = ({ points: total, isRecord, verdict }) => $h`
		<div class="game-veil display-flex flex-direction-column align-items-center justify-content-center text-align-center padding" id="result" key="result">
			<div class=${`points ${isRecord ? 'points-record' : ''}`}>${total}</div>
			<div class="verdict">${verdict}</div>
			${unsavedPoints.value > 0 && $h`<a href="#" class="button button-large button-round button-tonal color-white" id="save-again" key="save-again" @click.prevent=${() => keepIfBest(0)}>${translate('save_points_again', { count: unsavedPoints.value })}</a>`}
			<a href="#" class="button button-large button-round button-fill" id="again" key="again" @click.prevent=${playAgain}>${translate('play_again')}</a>
			<a href="#" class="button button-large button-round color-white back" id="leave" key="leave">${translate('leaderboard')}</a>
		</div>`;

	return () => $h`
		<div class="page no-navbar no-swipeback" data-name="play">
			<div class="game">
				<!-- Phones allow sound when the finger is lifted, not when it touches. -->
				<canvas id="scene" aria-label=${translate('the_game')} @pointerdown=${tapped} @pointerup=${allowSound}></canvas>
				${result.value
					? end(result.value)
					: $h`<div class="game-score text-align-center" key="score">
						<div class="points" id="points">${points.value}</div>
						${myRecord() > 0 && $h`<div>${translate('record', { points: myRecord() })}</div>`}
					</div>`}
				${points.value === 0 && !result.value && !isPaused.value && $h`<div class="game-hint verdict text-align-center" id="how-to" key="how-to">${translate('tap_to_jump')}</div>`}
				${isPaused.value && $h`<div class="game-veil verdict display-flex align-items-center justify-content-center" id="paused" key="paused">${translate('paused')}</div>`}
				<div class="game-bar display-flex justify-content-space-between">
					<a href="#" class="link icon-only back" id="close" aria-label=${translate('leave')}>${icon('xmark', 'close')}</a>
					<a href="#" class="link icon-only" id="sound" aria-label=${hasSound.value ? translate('sound_off') : translate('sound_on')} @click.prevent=${switchSound}>
						${hasSound.value ? icon('speaker_2_fill', 'volume_up') : icon('speaker_slash_fill', 'volume_off')}
					</a>
				</div>
			</div>
		</div>`;
}
