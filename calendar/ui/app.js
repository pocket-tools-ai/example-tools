import { callAll, createOperation, manifest, offerApp, readOnly, showingRoute, topic } from './__api.js';
import { dayOf, longDay, monthTitle, startOf, today } from './days.js';
import { topicStores } from './lib/logs.js';

const { name } = await manifest();
document.title = name;

const eventsTopic = await topic('events');

// ---- The events, from the operations ----

// An edit says only what it changes, `null` for a time taken away, so two
// people changing different things of an event both keep what they did.
function eventsFrom(ops) {
	const byHash = new Map();
	for (const { hash, type, payload } of ops) {
		const { event, ...changes } = payload;
		if (type === 'add-event') byHash.set(hash, { ...payload, hash });
		if (type === 'edit-event' && byHash.has(event)) byHash.set(event, { ...byHash.get(event), ...changes });
		if (type === 'remove-event') byHash.delete(event);
	}
	return [...byHash.values()];
}

const eventsOf = topicStores('events', { events: eventsFrom });

// What lasts all day goes first.
const byStart = (a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.title.localeCompare(b.title);

function timesOf({ start, end }) {
	if (!start) return 'Tot el dia';
	return end && end >= start ? `${start} – ${end}` : start;
}

// ---- Writing ----

const toast = text => app.toast.show({ text, closeTimeout: 2500 });

// The screen changes when the operation comes back through the log, not here.
async function write(opType, payload) {
	try {
		await createOperation(eventsTopic, opType, payload);
		return true;
	} catch (error) {
		console.warn(error);
		// Only looking, the app was offered instead.
		if (!readOnly) toast('No s’ha pogut desar');
		return false;
	}
}

// ---- Dialogs ----

// Framework7's dialogs take markup, unlike `$h`: what people typed is escaped
// before it goes in one.
const escaped = text => text.replace(/[&<>"]/g, character => `&#${character.charCodeAt()};`);

// A confirmation names what it does, in red where it cannot be undone.
const confirmDestructive = ({ title, text, action, onConfirm }) =>
	app.dialog
		.create({ title, text, buttons: [{ text: 'Cancel·la' }, { text: action, color: 'red', onClick: onConfirm }] })
		.open();

// ---- Bars ----

const saveClass = ($theme, ready) =>
	`${$theme.md ? 'button button-fill button-round margin-right' : 'link'} ${ready ? '' : 'disabled'}`;

// Material's top app bar is the page's own ground until the page scrolls
// under it; iOS's bar is always there.
const navbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar');
const detailNavbarClass = 'navbar navbar-transparent detail-navbar';
// The first page of an iOS app has a large title that shrinks as it scrolls.
const firstNavbarClass = $theme => ($theme.md ? 'navbar navbar-transparent' : 'navbar navbar-large');

// ---- The month, and the events of the day picked in it ----

async function Month(props, context) {
	const { $h, $f7, $ref, $theme, $onMounted, $onBeforeUnmount } = context;
	const { events } = await eventsOf(context);
	const picked = $ref(today());
	const month = $ref(picked.value.slice(0, 7));
	// Of the person's other tools. The first time, the app asks which may answer.
	const others = $ref([]);

	async function readOthers() {
		// Only looking, there are no other tools.
		if (readOnly) return;
		const asked = month.value;
		try {
			const results = await callAll('events', { from: `${asked}-01`, to: `${asked}-31` });
			if (asked !== month.value) return;
			others.value = results.flatMap(({ tool, output }) =>
				(output?.events ?? []).map(event => ({ ...event, from: tool.name })),
			);
		} catch (error) {
			// The person's own events are still all here.
			console.warn(error);
		}
	}

	const all = () => [...events.value, ...others.value];

	// Framework7's calendar draws itself: it is told what changed, here.
	let calendar;
	let marked = '';
	function markBusyDays() {
		const busy = [...new Set(all().map(event => event.day))].sort();
		if (!calendar || busy.join() === marked) return;
		marked = busy.join();
		calendar.params.events = busy.map(day => ({ date: startOf(day), color: 'var(--f7-theme-color)' }));
		calendar.update();
	}
	$onMounted(() => {
		calendar = $f7.calendar.create({
			containerEl: '#month',
			value: [startOf(picked.value)],
			toolbar: false,
			firstDay: 1,
			weekendDays: [],
		});
		// After it is made: it calls these while being made, too.
		calendar.on('change', (_calendar, [date]) => (picked.value = dayOf(date)));
		// What it passes is the month being left.
		calendar.on('monthYearChangeStart', ({ currentYear, currentMonth }) => {
			const shown = dayOf(new Date(currentYear, currentMonth, 1)).slice(0, 7);
			if (shown === month.value) return;
			month.value = shown;
			readOthers();
		});
		markBusyDays();
		readOthers();
	});
	context.$onUpdated(markBusyDays);
	$onBeforeUnmount(() => calendar?.destroy());

	const goToToday = () => {
		const date = new Date();
		calendar.setValue([startOf(today())]);
		calendar.setYearMonth(date.getFullYear(), date.getMonth());
	};

	const ownEvent = event => $h`
		<li key=${event.hash}>
			<a href=${`/event/${event.hash}/`} class="item-link item-content">
				<div class="item-inner">
					<div class="item-title">
						${event.title}
						<div class="item-footer">${timesOf(event)}</div>
					</div>
				</div>
			</a>
		</li>`;

	const othersEvent = (event, index) => $h`
		<li key=${`other-${index}`}>
			<div class="item-content">
				<div class="item-inner">
					<div class="item-title">
						${event.title}
						<div class="item-footer">${timesOf(event)}</div>
					</div>
					<div class="item-after">${event.from}</div>
				</div>
			</div>
		</li>`;

	return () => {
		const ofDay = list => list.filter(event => event.day === picked.value).sort(byStart);
		const own = ofDay(events.value);
		const fromOthers = ofDay(others.value);
		const newEvent = `/event/new/${picked.value}/`;
		return $h`
		<div class="page" data-name="month">
			<div class=${firstNavbarClass($theme)}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					${$theme.ios && $h`<div class="left"><a href="#" class="link" id="today" @click.prevent=${goToToday}>Avui</a></div>`}
					<div class="title">${name}</div>
					${($theme.md || !readOnly) && $h`<div class="right">
						${$theme.md && $h`<a href="#" class="link icon-only" id="today" aria-label="Avui" @click.prevent=${goToToday}><i class="icon material-icons">today</i></a>`}
						${$theme.ios && !readOnly && $h`<a href=${newEvent} class="link icon-only" id="add-button" aria-label="Afegeix"><i class="icon f7-icons">plus</i></a>`}
					</div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			!readOnly &&
			$h`<div class="fab fab-right-bottom">
				<a href=${newEvent} id="add-button" aria-label="Afegeix"><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content">
				<div class="display-flex justify-content-space-between align-items-center padding-horizontal">
					<a href="#" class="link icon-only" id="previous" aria-label="Mes anterior" @click.prevent=${() => calendar.prevMonth()}><i class="icon icon-prev"></i></a>
					<strong id="month-title">${monthTitle(month.value)}</strong>
					<a href="#" class="link icon-only" id="next" aria-label="Mes següent" @click.prevent=${() => calendar.nextMonth()}><i class="icon icon-next"></i></a>
				</div>
				<div id="month"></div>
				<div class="block-title" id="picked-day">${longDay(picked.value)}</div>
				${own.length + fromOthers.length > 0
					? $h`<div class=${`list list-strong inset list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul id="events">${own.map(ownEvent)}${fromOthers.map(othersEvent)}</ul></div>`
					: $h`<div class="block text-align-center" id="empty">No hi ha res aquest dia.</div>`}
			</div>
		</div>`;
	};
}

// ---- One event ----

async function EventDetails(props, context) {
	const { $h, $f7router, $theme } = context;
	const { events } = await eventsOf(context);

	const askToRemove = event =>
		confirmDestructive({
			title: 'Esborrar-ho?',
			text: `Ningú més veurà «${escaped(event.title)}».`,
			action: 'Esborra',
			onConfirm: async () => {
				if (await write('remove-event', { event: event.hash })) $f7router.back();
			},
		});

	const detail = (id, iosIcon, mdIcon, text) => $h`
		<li key=${id}>
			<div class="item-content">
				<div class="item-media">${$theme.ios ? $h`<i class="icon f7-icons">${iosIcon}</i>` : $h`<i class="icon material-icons">${mdIcon}</i>`}</div>
				<div class="item-inner"><div class="item-title" id=${id}>${text}</div></div>
			</div>
		</li>`;

	return () => {
		const event = events.value.find(({ hash }) => hash === props.event);
		return $h`
		<div class="page" data-name="event">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label="Enrere"><i class="icon icon-back"></i></a></div>
					<div class="title">${event?.title}</div>
					${event &&
					!readOnly &&
					$h`<div class="right">
						${$theme.ios
							? $h`<a href=${`/event/${event.hash}/edit/`} class="link" id="event-edit">Edita</a>`
							: $h`<a href=${`/event/${event.hash}/edit/`} class="link icon-only" id="event-edit" aria-label="Edita"><i class="icon material-icons">edit</i></a>
								<a href="#" class="link icon-only" id="event-remove" aria-label="Esborra" @click.prevent=${() => askToRemove(event)}><i class="icon material-icons">delete</i></a>`}
					</div>`}
				</div>
			</div>
			<div class="page-content">
				${event
					? $h`<div key="details">
						<div class="block-title block-title-large detail-title" id="event-name">${event.title}</div>
						<div class="list list-strong inset list-dividers-ios"><ul>
							${detail('event-date', 'calendar', 'event', longDay(event.day))}
							${detail('event-times', 'clock', 'schedule', timesOf(event))}
						</ul></div>
						${$theme.ios &&
						!readOnly &&
						$h`<div class="list list-strong inset"><ul>
							<li><a href="#" class="list-button color-red" id="event-remove" @click.prevent=${() => askToRemove(event)}>Esborra</a></li>
						</ul></div>`}
					</div>`
					: $h`<div class="block text-align-center" id="removed" key="removed">Això ja no hi és: algú ho ha esborrat.</div>`}
			</div>
		</div>`;
	};
}

// ---- Adding and editing: one popup, with its own address ----

const FIELDS = ['title', 'day', 'start', 'end'];

async function EventPopup(props, context) {
	const { $h, $f7router, $ref, $theme, $onBeforeUnmount } = context;
	const { events } = await eventsOf(context);
	const current = () => events.value.find(event => event.hash === props.event);
	const removed = props.event && !current();
	// Worked out once: a redraw must never write over what is being typed.
	const atOpening = { title: '', day: props.day ?? today(), start: '', end: '' };
	for (const field of FIELDS) atOpening[field] = current()?.[field] ?? atOpening[field];
	const typed = $ref({ ...atOpening });
	const saving = $ref(false);

	const changes = () => FIELDS.filter(field => typed.value[field].trim() !== atOpening[field]);
	const endProblem = () => {
		const { start, end } = typed.value;
		if (end && !start) return 'Digues també quan comença';
		return end && end < start ? 'No pot acabar abans de començar' : null;
	};
	const canSave = () => typed.value.title.trim() && typed.value.day && !endProblem() && !saving.value;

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
		if (props.event && !current()) return toast('Algú ho ha esborrat mentre ho editaves');
		if (props.event && changes().length === 0) return leave();
		saving.value = true;
		const valueOf = field => typed.value[field].trim();
		const saved = props.event
			? await write('edit-event', { event: props.event, ...Object.fromEntries(changes().map(field => [field, valueOf(field) || null])) })
			: await write('add-event', Object.fromEntries(FIELDS.filter(valueOf).map(field => [field, valueOf(field)])));
		saving.value = false;
		if (saved) leave();
	};

	const cancel = () => {
		if (removed || changes().length === 0) return leave();
		confirmDestructive({
			title: 'Descartar els canvis?',
			text: 'El que has escrit es perdrà.',
			action: 'Descarta',
			onConfirm: leave,
		});
	};

	const field = (key, label, type, problem) => $h`
		<li class=${`item-content item-input ${problem ? 'item-input-with-error-message item-input-invalid' : ''}`}>
			<div class="item-inner">
				<div class="item-title item-label">${label}</div>
				<div class="item-input-wrap">
					<input id=${`event-${key}`} type=${type} maxlength="200" value=${atOpening[key]}
						@input=${event => (typed.value = { ...typed.value, [key]: event.target.value })} />
					${problem && $h`<div class="item-input-error-message">${problem}</div>`}
				</div>
			</div>
		</li>`;

	return () => $h`
		<div class="popup" id="event-popup">
			<div class="view">
				<div class="page">
					<div class=${navbarClass($theme)}>
						<div class="navbar-bg"></div>
						<div class="navbar-inner">
							<div class="left">
								<a href="#" class="link" id="event-cancel" aria-label="Cancel·la" @click.prevent=${cancel}>
									<span class="if-not-md">Cancel·la</span>
									<i class="icon material-icons md-only">close</i>
								</a>
							</div>
							<div class="title">${props.event ? 'Edita' : 'Afegeix'}</div>
							${!removed &&
							$h`<div class="right">
								<a href="#" class=${saveClass($theme, canSave())} id="event-save" @click.prevent=${save}><b>Desa</b></a>
							</div>`}
						</div>
					</div>
					<div class="page-content">
						${removed
							? $h`<div class="block text-align-center" id="removed">Això ja no hi és: algú ho ha esborrat.</div>`
							: $h`<form class="list list-strong-ios inset-ios list-dividers-ios" @submit.prevent=${save}>
								<ul>
									${field('title', 'Què', 'text')}
									${field('day', 'Dia', 'date')}
									${field('start', 'Comença', 'time')}
									${field('end', 'Acaba', 'time', endProblem())}
								</ul>
							</form>`}
					</div>
				</div>
			</div>
		</div>`;
}

// Framework7 measures how far a page scrolls only as it opens, when it may still
// be empty, and then iOS's large title never shrinks: without it, it does.
document.addEventListener('scroll', ({ target }) => delete target.f7ScrollableDistance, true);

const app = new Framework7({
	el: '#app',
	// The look chosen in the app, which it puts in the tool's address.
	theme: new URLSearchParams(location.search).get('theme') ?? 'auto',
	darkMode: 'auto',
	// Framework7's own buttons, which only its prompts show here.
	dialog: { buttonOk: 'Desa', buttonCancel: 'Cancel·la' },
	routes: [
		{ path: '/', component: Month },
		{ path: '/event/new/:day/', popup: { component: EventPopup } },
		{ path: '/event/:event/', component: EventDetails },
		{ path: '/event/:event/edit/', popup: { component: EventPopup } },
	],
});

// The first screen is in: the loading screen goes.
app.once('pageInit', () => document.getElementById('loading')?.remove());

// Opened from its link on the web, where only looking is possible: a bar
// along the bottom of every page says so, as the app's own bars look, and
// tapping it offers the app.
if (readOnly) {
	const bar = document.createElement('div');
	bar.className = 'toolbar toolbar-bottom';
	bar.id = 'read-only';
	bar.innerHTML = `
		<div class="toolbar-inner justify-content-center">
			<a href="#" class="link">
				<i class="icon f7-icons if-not-md">eye</i>
				<i class="icon material-icons md-only">visibility</i>
				<span class="margin-left-half">Només de lectura</span>
			</a>
		</div>`;
	bar.querySelector('a').addEventListener('click', event => {
		event.preventDefault();
		offerApp();
	});
	// Before the pages: Framework7 makes room for it under each of them.
	app.views.main.el.prepend(bar);
}

// Opened from one of its notifications, or from a link: at the route it
// named, once the first page is in. The router drops a move asked for while
// it still puts that one in.
const route = new URLSearchParams(location.search).get('route');
if (route) {
	app.once('pageInit', () => setTimeout(() => app.views.main.router.navigate(route)));
}
// A link to the tool opens where the person is.
// The path alone: the first page's address carries what the app put in it.
app.views.main.router.on('routeChanged', newRoute => showingRoute(newRoute.path));
