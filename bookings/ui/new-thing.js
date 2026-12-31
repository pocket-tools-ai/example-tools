import { createOperation, translate } from './__api.js';
import { bookingsTopic } from './bookings.js';
import { confirmDiscard, navbarClass, saveClass, sayItWasNotSaved } from './lib/screens.js';
import { closingMinutes, minutesOf, slotsOf } from './slots.js';

// Those that the rule takes.
const hoursText = count => translate('hours', { count });
const SLOT_LENGTHS = { 30: translate('half_an_hour'), 60: hoursText(1), 90: translate('hour_and_a_half'), 120: hoursText(2), 180: hoursText(3), 240: hoursText(4), 360: hoursText(6), 720: hoursText(12) };

const AT_OPENING = { name: '', opens: '08:00', closes: '22:00', slotMinutes: '60' };

/** Tells the app `thingAdded`, with its hash, once it is written. */
export async function NewThing(props, context) {
	const { $h, $f7, $f7router, $on, $ref, $onBeforeUnmount } = context;
	const typed = $ref(AT_OPENING);
	const saving = $ref(false);

	const thing = () => ({ ...typed.value, name: typed.value.name.trim(), slotMinutes: Number(typed.value.slotMinutes) });
	const hasHours = () => Boolean(typed.value.opens && typed.value.closes);
	const closesProblem = () =>
		hasHours() && closingMinutes(typed.value.closes) <= minutesOf(typed.value.opens) && translate('closes_too_early');
	const lengthProblem = () =>
		hasHours() && !closesProblem() && slotsOf(thing()).length === 0 && translate('slot_too_long');
	const canSave = () => thing().name && hasHours() && slotsOf(thing()).length > 0 && !saving.value;

	// Once: cancelling while it is being saved asks for both, and the second
	// would close the page behind.
	let left = false;
	const leave = () => {
		if (!left) $f7router.back();
		left = true;
	};
	$onBeforeUnmount(() => (left = true));

	const save = async () => {
		if (!canSave()) return;
		saving.value = true;
		try {
			$f7.emit('thingAdded', await createOperation(bookingsTopic, 'add-thing', thing()));
			leave();
		} catch (error) {
			sayItWasNotSaved(error);
		}
		saving.value = false;
	};

	const cancel = () => {
		if (Object.keys(AT_OPENING).every(field => typed.value[field] === AT_OPENING[field])) return leave();
		confirmDiscard(leave);
	};

	$on('popupOpened', () => document.getElementById('new-name')?.focus());

	const rememberTyped = ({ target }) => (typed.value = { ...typed.value, [target.name]: target.value });

	const field = (label, control, problem) => $h`
		<li class=${`item-content item-input ${problem ? 'item-input-with-error-message item-input-invalid' : ''}`}>
			<div class="item-inner">
				<div class="item-title item-label">${label}</div>
				<div class=${`item-input-wrap ${label === translate('slot_length') ? 'input-dropdown-wrap' : ''}`}>
					${control}
					${problem && $h`<div class="item-input-error-message">${problem}</div>`}
				</div>
			</div>
		</li>`;

	const whatItGives = () => {
		if (!hasHours()) return '';
		const slots = slotsOf(thing());
		if (slots.length === 0) return '';
		return translate('slots_each_day', { count: slots.length, first: slots[0].times, last: slots.at(-1).times });
	};

	return () => $h`
		<div class="popup" id="new-thing">
			<div class="view"><div class="page">
				<div class=${navbarClass}>
					<div class="navbar-bg"></div>
					<div class="navbar-inner">
						<div class="left">
							<a href="#" class="link" id="new-cancel" aria-label=${translate('cancel')} @click.prevent=${cancel}>
								<span class="if-not-md">${translate('cancel')}</span>
								<i class="icon material-icons md-only">close</i>
							</a>
						</div>
						<div class="title">${translate('new_thing')}</div>
						<div class="right">
							<a href="#" class=${saveClass(canSave())} id="new-save" @click.prevent=${save}><b>${translate('save')}</b></a>
						</div>
					</div>
				</div>
				<div class="page-content">
					<form class="list list-strong-ios inset-ios list-dividers-ios" @submit.prevent=${save}>
						<ul>
							${field(translate('what_is_booked'), $h`<input id="new-name" name="name" type="text" maxlength="30" placeholder=${translate('example_thing')} @input=${rememberTyped} />`)}
							${field(translate('opens'), $h`<input id="new-opens" name="opens" type="time" value=${AT_OPENING.opens} @input=${rememberTyped} />`)}
							${field(translate('closes'), $h`<input id="new-closes" name="closes" type="time" value=${AT_OPENING.closes} @input=${rememberTyped} />`, closesProblem())}
							${field(translate('slot_length'), $h`<select id="new-length" name="slotMinutes" @change=${rememberTyped}>
								${Object.entries(SLOT_LENGTHS).map(([minutes, text]) => $h`<option value=${minutes} selected=${minutes === AT_OPENING.slotMinutes}>${text}</option>`)}
							</select>`, lengthProblem())}
						</ul>
					</form>
					<div class="block" id="what-it-gives">${whatItGives()}</div>
				</div>
			</div></div>
		</div>`;
}
