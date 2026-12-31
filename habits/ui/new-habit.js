import { translate } from './__api.js';
import { WEEKDAYS } from './days.js';
import { dayButtons } from './day-buttons.js';
import { addHabit } from './habits.js';
import { confirmDiscard, navbarClass, saveClass } from './lib/screens.js';

const EVERY_DAY = WEEKDAYS.map(({ weekday }) => weekday);

export function NewHabit(props, context) {
	const { $h, $f7router, $on, $ref, $onBeforeUnmount } = context;
	const habitName = $ref('');
	const weekdays = $ref(EVERY_DAY);
	const saving = $ref(false);
	const canSave = () => habitName.value.trim() && weekdays.value.length > 0 && !saving.value;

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
		const saved = await addHabit({ name: habitName.value.trim(), weekdays: weekdays.value });
		saving.value = false;
		if (saved) leave();
	};

	const cancel = () => {
		if (!habitName.value.trim() && weekdays.value.length === EVERY_DAY.length) return leave();
		confirmDiscard(leave);
	};

	$on('popupOpened', () => document.getElementById('new-name')?.focus());

	const pickOrUnpick = picked => {
		const isPicked = weekdays.value.includes(picked);
		weekdays.value = EVERY_DAY.filter(weekday => (weekday === picked ? !isPicked : weekdays.value.includes(weekday)));
	};

	return () => $h`
		<div class="popup" id="new-habit">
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
						<div class="title">${translate('new_habit')}</div>
						<div class="right">
							<a href="#" class=${saveClass(canSave())} id="new-save" @click.prevent=${save}><b>${translate('save')}</b></a>
						</div>
					</div>
				</div>
				<div class="page-content">
					<div>
						<form class="list list-strong-ios inset-ios" @submit.prevent=${save}>
							<ul><li class="item-content item-input"><div class="item-inner">
								<div class="item-title item-label">${translate('what')}</div>
								<div class="item-input-wrap">
									<input id="new-name" type="text" maxlength="100" placeholder=${translate('example_habit')} @input=${event => (habitName.value = event.target.value)} />
								</div>
							</div></li></ul>
						</form>
						<div class="block-title">${translate('which_days')}</div>
						<div class="card" id="new-weekdays">
							${dayButtons($h, WEEKDAYS.map(({ weekday, short, name }) => ({ key: weekday, text: short, label: name, isOn: weekdays.value.includes(weekday) })), pickOrUnpick)}
						</div>
						${weekdays.value.length === 0 && $h`<div class="block-footer margin-top padding-horizontal text-color-red" id="no-weekdays">${translate('choose_a_day')}</div>`}
					</div>
				</div>
			</div></div>
		</div>`;
}
