import { manifest, me, readOnly, topic, translate } from './__api.js';
import { shownDay, today } from './days.js';
import { balancesOf, fewestPayments, ledgerFrom, nameWithoutTool, personByName, splitEqually } from './ledger.js';
import { topicStores } from './lib/logs.js';
import { avatarOf, introduceMyself, profilesOf, refreshMyProfile } from './lib/profiles.js';
import {
	confirmDestructive,
	confirmDiscard,
	detailNavbarClass,
	emptyScreen,
	escaped,
	firstNavbarClass,
	leaveIfStillHere,
	navbarClass,
	saveClass,
	startApp,
	toast,
	write,
} from './lib/screens.js';
import { centsFrom, shownMoney, typedMoney } from './money.js';
import { nameInList, peopleFrom, whatIsOwed, whatWasPaid, whoPaid } from './people.js';

const { name } = await manifest();
document.title = name;

const myId = await me();
const expensesTopic = await topic('expenses');
const ledgerOf = topicStores('expenses', { ledger: ledgerFrom });

// ---- What is owed, and what was spent ----

function byDay(entries) {
	const days = new Map();
	// The last one written goes first.
	for (const entry of [...entries].reverse()) days.set(entry.day, [...(days.get(entry.day) ?? []), entry]);
	return [...days].sort(([a], [b]) => b.localeCompare(a));
}

async function Overview(props, context) {
	const { $h, $f7, $theme } = context;
	const { ledger } = await ledgerOf(context);
	const { profiles } = await profilesOf(context);

	const askToSettle = (people, debt) => {
		const { from, to, amount } = debt;
		const after = ledger.value.lastPaymentBetween(from, to);
		const markAsPaid = () => write(expensesTopic, 'add-payment', { from, to, amount, day: today(), ...(after && { after }) });
		$f7.dialog
			.create({
				title: translate('already_paid_title'),
				text: translate('already_paid_text', { debt: escaped(whatIsOwed(people, debt)) }),
				buttons: [{ text: translate('cancel') }, { text: translate('settle'), onClick: markAsPaid }],
			})
			.open();
	};

	const askIfItIsMe = nameWritten =>
		$f7.dialog
			.create({
				title: translate('are_you_title', { name: escaped(nameWritten) }),
				text: translate('are_you_text'),
				buttons: [
					{ text: translate('cancel') },
					{ text: translate('its_me'), onClick: () => write(expensesTopic, 'claim-name', { name: nameWritten }) },
				],
			})
			.open();

	const myBalance = balance => $h`
		<div class="block text-align-center" id="balance">
			${balance === 0 ? translate('you_are_even') : balance < 0 ? translate('you_have_to_pay') : translate('you_are_owed')}
			<strong>${shownMoney(Math.abs(balance))}</strong>
		</div>`;

	// Whoever was written down by name before having the tool. Last for those
	// already in some expense, who may have added one before saying it.
	const namesToClaim = names => $h`
		<div class="block-title">${translate('are_you_one_of_these')}</div>
		<div class="list list-strong inset list-dividers-ios"><ul id="names-to-claim">
			${names.map(nameWritten => $h`
				<li key=${nameWritten}><a href="#" class="list-button" @click.prevent=${() => askIfItIsMe(nameWritten)}>${nameWritten}</a></li>`)}
		</ul></div>`;

	const debtRow = (people, debt) => $h`
		<li key=${`${debt.from} ${debt.to}`}>
			<a href="#" class="item-link item-content no-chevron" @click.prevent=${() => askToSettle(people, debt)}>
				<div class="item-media">${avatarOf($h, people, debt.from)}</div>
				<div class="item-inner">
					<div class="item-title">${whatIsOwed(people, debt)}</div>
					<div class="item-after margin-left-half text-color-primary">${translate('settle')}</div>
				</div>
			</a>
		</li>`;

	const entryRow = (people, entry) => $h`
		<li key=${entry.hash}>
			<a href=${`/entry/${entry.hash}/`} class="item-link item-content">
				<div class="item-media">${avatarOf($h, people, entry.isExpense ? entry.payer : entry.from)}</div>
				<div class="item-inner">
					<div class="item-title">
						${entry.isExpense ? entry.title : whatWasPaid(people, entry)}
						<div class="item-footer">${entry.isExpense ? whoPaid(people, entry.payer) : translate('payment')}</div>
					</div>
					<div class="item-after">${shownMoney(entry.amount)}</div>
				</div>
			</a>
		</li>`;

	const overview = () => {
		const { entries } = ledger.value;
		const people = peopleFrom(profiles.value, ledger.value);
		const balances = balancesOf(entries);
		const isMine = ({ from, to }) => from === myId || to === myId;
		const debts = fewestPayments(balances).sort((a, b) => isMine(b) - isMine(a));
		const isInSome = balances.has(myId);
		const hasClaimedOne = [...ledger.value.ownerOfName.values()].includes(myId);
		const names = [...balances.keys()].map(nameWithoutTool).filter(Boolean);
		const mayClaim = !readOnly && !hasClaimedOne && names.length > 0;
		return $h`
			<div key="overview">
				${isInSome && myBalance(balances.get(myId))}
				${!isInSome && mayClaim && namesToClaim(names)}
				${debts.length > 0 && $h`
					<div class="block-title">${translate('to_be_even')}</div>
					<div class="list list-strong inset list-dividers-ios"><ul id="debts">${debts.map(debt => debtRow(people, debt))}</ul></div>`}
				<div id="entries">
					${byDay(entries).map(([day, ofDay]) => $h`
						<div key=${day}>
							<div class="block-title">${shownDay(day)}</div>
							<div class=${`list list-strong inset list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul>${ofDay.map(entry => entryRow(people, entry))}</ul></div>
						</div>`)}
				</div>
				${isInSome && mayClaim && namesToClaim(names)}
			</div>`;
	};

	return () => $h`
		<div class="page" data-name="overview">
			<div class=${firstNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && $h`<div class="right"><a href="/entry/new/" class="link icon-only" id="add-button" aria-label=${translate('add')}><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			$h`<div class="fab fab-right-bottom">
				<a href="/entry/new/" id="add-button" aria-label=${translate('add')}><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content">
				${ledger.value.entries.length > 0
					? overview()
					: emptyScreen($h, { id: 'empty', iosIcon: 'money_euro_circle', mdIcon: 'receipt_long', text: readOnly ? translate('empty_to_look_at') : translate('empty') })}
			</div>
		</div>`;
}

// ---- One expense, or one payment ----

async function EntryDetails(props, context) {
	const { $h, $theme } = context;
	const { ledger } = await ledgerOf(context);
	const { profiles } = await profilesOf(context);

	const askToRemove = (entry, title) =>
		confirmDestructive({
			title: translate('remove_title'),
			text: translate('remove_expense_text', { title: escaped(title) }),
			action: translate('remove'),
			onConfirm: async () => {
				if (await write(expensesTopic, 'remove-entry', { entry: entry.hash })) leaveIfStillHere(context);
			},
		});

	const detail = (id, iosIcon, mdIcon, text) => $h`
		<li key=${id}>
			<div class="item-content">
				<div class="item-media">${$theme.ios ? $h`<i class="icon f7-icons">${iosIcon}</i>` : $h`<i class="icon material-icons">${mdIcon}</i>`}</div>
				<div class="item-inner"><div class="item-title" id=${id}>${text}</div></div>
			</div>
		</li>`;

	const share = (people, person, amount) => $h`
		<li key=${person}>
			<div class="item-content">
				<div class="item-media">${avatarOf($h, people, person)}</div>
				<div class="item-inner">
					<div class="item-title">${nameInList(people, person)}</div>
					<div class="item-after">${shownMoney(amount)}</div>
				</div>
			</div>
		</li>`;

	return () => {
		const entry = ledger.value.entries.find(({ hash }) => hash === props.entry);
		const people = peopleFrom(profiles.value, ledger.value);
		const title = entry && (entry.isExpense ? entry.title : whatWasPaid(people, entry));
		const editAddress = entry?.isExpense && `/entry/${entry.hash}/edit/`;
		return $h`
		<div class="page" data-name="entry">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${title}</div>
					${entry &&
					!readOnly &&
					($theme.md || editAddress) &&
					$h`<div class="right">
						${editAddress &&
						($theme.ios
							? $h`<a href=${editAddress} class="link" id="entry-edit">${translate('edit')}</a>`
							: $h`<a href=${editAddress} class="link icon-only" id="entry-edit" aria-label=${translate('edit')}><i class="icon material-icons">edit</i></a>`)}
						${$theme.md && $h`<a href="#" class="link icon-only" id="entry-remove" aria-label=${translate('remove')} @click.prevent=${() => askToRemove(entry, title)}><i class="icon material-icons">delete</i></a>`}
					</div>`}
				</div>
			</div>
			<div class="page-content">
				${entry
					? $h`<div key="details">
						<div class="block-title block-title-large detail-title" id="entry-title">${title}</div>
						<div class="list list-strong inset list-dividers-ios"><ul>
							${detail('entry-amount', 'money_euro', 'euro', shownMoney(entry.amount))}
							${entry.isExpense && detail('entry-payer', 'person', 'person', whoPaid(people, entry.payer))}
							${detail('entry-day', 'calendar', 'event', shownDay(entry.day))}
						</ul></div>
						${entry.isExpense &&
						$h`<div class="block-title">${translate('each_ones_share')}</div>
						<div class="list list-strong inset list-dividers-ios"><ul id="shares">
							${[...people.keys()].filter(person => entry.shares.has(person)).map(person => share(people, person, entry.shares.get(person)))}
						</ul></div>`}
						${$theme.ios &&
						!readOnly &&
						$h`<div class="list list-strong inset"><ul>
							<li><a href="#" class="list-button color-red" id="entry-remove" @click.prevent=${() => askToRemove(entry, title)}>${translate('remove')}</a></li>
						</ul></div>`}
					</div>`
					: emptyScreen($h, { id: 'removed', iosIcon: 'trash', mdIcon: 'delete_outline', text: translate('already_gone') })}
			</div>
		</div>`;
	};
}

// ---- Adding and editing an expense: one popup, with its own address ----

const FIELDS = ['title', 'amount', 'payer', 'day', 'among'];

async function ExpensePopup(props, context) {
	const { $h, $f7, $f7router, $ref, $theme, $onBeforeUnmount } = context;
	const { ledger } = await ledgerOf(context);
	const { profiles } = await profilesOf(context);
	const current = () => ledger.value.entries.find(({ hash, isExpense }) => isExpense && hash === props.entry);
	const removed = props.entry && !current();

	// Who takes part without the tool is only written with the expense.
	const namesAdded = $ref([]);
	const everyone = () => {
		const people = peopleFrom(profiles.value, ledger.value);
		for (const nameAdded of namesAdded.value) {
			const person = ledger.value.whoIs(personByName(nameAdded));
			if (!people.has(person)) people.set(person, { name: nameAdded });
		}
		return people;
	};

	// Worked out once: a redraw must never write over what is being typed.
	const { title, amount, payer, day, shares } = current() ?? { title: '', payer: myId, day: today(), shares: everyone() };
	const atOpening = { title, amount: amount ? typedMoney(amount) : '', payer, day, among: [...shares.keys()].sort() };
	const draft = $ref(atOpening);
	const saving = $ref(false);
	const change = changes => (draft.value = { ...draft.value, ...changes });

	// Someone written by name may say who they are while this is open.
	const peopleNow = () => {
		const { whoIs } = ledger.value;
		return { payer: whoIs(draft.value.payer), among: [...new Set(draft.value.among.map(whoIs))].sort() };
	};

	const fieldsChanged = () => FIELDS.filter(field => String(draft.value[field]) !== String(atOpening[field]));
	const amountProblem = () => draft.value.amount.trim() && !centsFrom(draft.value.amount) && translate('amount_needed');
	const canSave = () => {
		const { title, amount, day, among } = draft.value;
		return title.trim() && centsFrom(amount) && day && among.length > 0 && !saving.value;
	};

	const include = (person, isIncluded) => {
		const others = peopleNow().among.filter(other => other !== person);
		change({ among: isIncluded ? [...others, person].sort() : others });
	};

	const askForSomeone = () =>
		$f7.dialog.prompt(translate('for_who_lacks_the_tool'), translate('what_are_they_called'), typed => {
			const nameAdded = typed.trim().replace(/\s+/g, ' ').slice(0, 40).trim();
			if (!nameAdded) return;
			const isSameName = ([, { name }]) => name.toLowerCase() === nameAdded.toLowerCase();
			const [alreadyHere] = [...everyone()].find(isSameName) ?? [];
			if (!alreadyHere) namesAdded.value = [...namesAdded.value, nameAdded];
			include(alreadyHere ?? personByName(nameAdded), true);
		});

	// Once: cancelling while it is being saved asks for both, and the second
	// would close the page behind.
	let left = false;
	const leave = () => {
		if (!left) $f7router.back();
		left = true;
	};
	$onBeforeUnmount(() => (left = true));

	const writeExpense = async () => {
		const expense = { ...draft.value, ...peopleNow(), title: draft.value.title.trim(), amount: centsFrom(draft.value.amount) };
		// The others have to know who paid.
		if (!props.entry) return (await introduceMyself()) && write(expensesTopic, 'add-expense', expense);
		// Naming the edit it follows keeps it after that, whatever the clocks say.
		const after = current().lastEdit && { after: current().lastEdit };
		const changes = Object.fromEntries(fieldsChanged().map(field => [field, expense[field]]));
		return write(expensesTopic, 'edit-expense', { expense: props.entry, ...changes, ...after });
	};

	const save = async () => {
		if (!canSave()) return;
		if (props.entry && !current()) return toast(translate('removed_while_editing'));
		if (props.entry && fieldsChanged().length === 0) return leave();
		saving.value = true;
		const saved = await writeExpense();
		saving.value = false;
		if (saved) leave();
	};

	const cancel = () => {
		if (removed || fieldsChanged().length === 0) return leave();
		confirmDiscard(leave);
	};

	const field = (id, label, control, problem) => $h`
		<li class=${`item-content item-input ${problem ? 'item-input-with-error-message item-input-invalid' : ''}`}>
			<div class="item-inner">
				<div class="item-title item-label">${label}</div>
				<div class=${`item-input-wrap ${id === 'expense-payer' ? 'input-dropdown-wrap' : ''}`}>
					${control}
					${problem && $h`<div class="item-input-error-message">${problem}</div>`}
				</div>
			</div>
		</li>`;

	const form = () => {
		const people = everyone();
		const { among, payer } = peopleNow();
		const shareOf = new Map(splitEqually(centsFrom(draft.value.amount) ?? 0, among));
		return $h`
			<div key="form">
				<form class="list list-strong-ios inset-ios list-dividers-ios" @submit.prevent=${save}><ul>
					${field('expense-title', translate('what'), $h`<input id="expense-title" type="text" maxlength="200" placeholder=${translate('example_expense')} value=${atOpening.title} @input=${event => change({ title: event.target.value })} />`)}
					${field('expense-amount', translate('amount_in_euros'), $h`<input id="expense-amount" type="text" inputmode="decimal" maxlength="20" placeholder=${typedMoney(0)} value=${atOpening.amount} @input=${event => change({ amount: event.target.value })} />`, amountProblem())}
					${field('expense-payer', translate('who_paid'), $h`
						<select id="expense-payer" @change=${event => change({ payer: event.target.value })}>
							${[...people.keys()].map(person => $h`<option key=${person} value=${person} selected=${person === payer}>${nameInList(people, person)}</option>`)}
						</select>`)}
					${field('expense-day', translate('day'), $h`<input id="expense-day" type="date" value=${atOpening.day} @input=${event => change({ day: event.target.value })} />`)}
				</ul></form>
				<div class="block-title">${translate('shared_among')}</div>
				<div class="list list-strong-ios inset-ios list-dividers-ios"><ul id="among">
					${[...people.keys()].map(person => $h`
						<li key=${person}>
							<label class="item-checkbox item-checkbox-icon-start item-content">
								<input type="checkbox" checked=${among.includes(person)} @change=${event => include(person, event.target.checked)} />
								<i class="icon icon-checkbox"></i>
								<div class="item-media">${avatarOf($h, people, person)}</div>
								<div class="item-inner">
									<div class="item-title">${nameInList(people, person)}</div>
									<div class="item-after">${shareOf.get(person) > 0 && shownMoney(shareOf.get(person))}</div>
								</div>
							</label>
						</li>`)}
					<li key="add-someone"><a href="#" class="list-button" id="add-someone" @click.prevent=${askForSomeone}>${translate('add_someone')}</a></li>
				</ul></div>
				${among.length === 0 && $h`<div class="block-footer" id="nobody">${translate('choose_someone')}</div>`}
			</div>`;
	};

	return () => $h`
		<div class="popup" id="expense-popup">
			<div class="view">
				<div class="page">
					<div class=${navbarClass}>
						<div class="navbar-bg"></div>
						<div class="navbar-inner">
							<div class="left">
								<a href="#" class="link" id="expense-cancel" aria-label=${translate('cancel')} @click.prevent=${cancel}>
									<span class="if-not-md">${translate('cancel')}</span>
									<i class="icon material-icons md-only">close</i>
								</a>
							</div>
							<div class="title">${props.entry ? translate('edit') : translate('new_expense')}</div>
							${!removed &&
							$h`<div class="right">
								<a href="#" class=${saveClass(canSave())} id="expense-save" @click.prevent=${save}><b>${translate('save')}</b></a>
							</div>`}
						</div>
					</div>
					<div class="page-content">
						${removed
							? emptyScreen($h, { id: 'removed', iosIcon: 'trash', mdIcon: 'delete_outline', text: translate('already_gone') })
							: form()}
					</div>
				</div>
			</div>
		</div>`;
}

startApp({
	colors: { primary: '#6741d9' },
	routes: [
		{ path: '/', component: Overview },
		{ path: '/entry/new/', popup: { component: ExpensePopup } },
		{ path: '/entry/:entry/', component: EntryDetails },
		{ path: '/entry/:entry/edit/', popup: { component: ExpensePopup } },
	],
});

refreshMyProfile();
