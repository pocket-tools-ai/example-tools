// Waiting for company: whoever asked, and who has joined, until the first starts it.
import { me, translate } from './__api.js';
import { circuitWithId } from './circuits.js';
import { avatarOf, introduceMyself, nameOf, profilesOf } from './lib/profiles.js';
import { emptyScreen, navbarClass } from './lib/screens.js';
import { beginRace } from './race.js';
import { MOST_RACERS, enterRoom, followStart, leaveRoom, redrawWithRooms, roomHostedBy } from './waiting-rooms.js';

const myId = await me();
// Whoever opens a room that was left hears it is there within this time.
const LOOKS_FOR_HOST_MS = 5000;

export async function Room(props, context) {
	const { $h, $f7router, $on, $ref, $onMounted, $onBeforeUnmount } = context;
	const { host } = props;
	const circuit = circuitWithId(props.circuit);
	const isMine = host === myId;
	const { profiles } = await profilesOf(context);
	const isLookingForHost = $ref(true);
	redrawWithRooms(context);

	let hasLeft = false;
	const goToRace = race => {
		if (hasLeft) return;
		hasLeft = true;
		beginRace(race);
		leaveRoom();
		$f7router.navigate('/race/', { reloadCurrent: true, transition: 'f7-fade' });
	};

	let stopFollowing = () => {};
	let looking;
	// The router drops a move asked for while this page is still coming in.
	$on('pageAfterIn', async () => {
		if (!circuit) return;
		if (!(await introduceMyself())) return hasLeft || $f7router.back();
		if (hasLeft) return;
		enterRoom(host, circuit);
		if (!isMine) stopFollowing = followStart(goToRace);
	});
	$onMounted(() => (looking = setTimeout(() => (isLookingForHost.value = false), LOOKS_FOR_HOST_MS)));
	$onBeforeUnmount(() => {
		hasLeft = true;
		clearTimeout(looking);
		stopFollowing();
		leaveRoom();
	});

	const racer = person => $h`
		<li key=${person}>
			<div class="item-content">
				<div class="item-media">${avatarOf($h, profiles.value, person)}</div>
				<div class="item-inner"><div class="item-title">${person === myId ? translate('you') : nameOf(profiles.value, person)}</div></div>
			</div>
		</li>`;

	const statusOf = racers => {
		if (!isMine) return translate('waiting_for_host', { name: nameOf(profiles.value, host) });
		if (racers.length === 1) return translate('asking_others');
		return racers.length === MOST_RACERS ? translate('all_here') : translate('start_or_wait');
	};

	return () => {
		const room = roomHostedBy(host);
		const racers = room?.racers ?? (isLookingForHost.value ? [host] : []);
		return $h`
		<div class="page" data-name="room">
			<div class=${navbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${circuit?.name}</div>
				</div>
			</div>
			<div class="page-content">
				${circuit && racers.length > 0
					? $h`<div key="waiting">
						<div class="block-title">${translate('who_will_race')}</div>
						<div class="list list-strong inset list-dividers-ios"><ul id="racers">${racers.map(racer)}</ul></div>
						<div class="block text-align-center">
							${(!isMine || racers.length === 1) && $h`<div class="preloader" key="preloader"></div>`}
							<div class="margin-top" id="room-status">${statusOf(racers)}</div>
							${isMine && $h`<a href="#" class=${`button button-fill button-large button-round margin-top ${racers.length > 1 ? '' : 'disabled'}`} id="start-race" key="start" @click.prevent=${() => goToRace({ circuit, racers })}>${translate('start')}</a>`}
						</div>
					</div>`
					: emptyScreen($h, { id: 'room-gone', iosIcon: 'flag', mdIcon: 'flag', text: translate('race_gone') })}
			</div>
		</div>`;
	};
}
