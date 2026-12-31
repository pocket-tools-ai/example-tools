import { callAll, callOne, language, manifest, me, readOnly, translate } from './__api.js';
import { addDayText } from './days.js';
import { avatarOf, nameOf, offerToIntroduceMyself, profilesOf, refreshMyProfile } from './lib/profiles.js';
import {
	confirmDestructive,
	detailNavbarClass,
	emptyScreen,
	escaped,
	firstNavbarClass,
	leaveIfStillHere,
	startApp,
	toast,
	write,
} from './lib/screens.js';
import { NewPoll } from './new-poll.js';
import { leadersOf, optionText, optionTitle, optionsVotedBy, peopleWhoVoted, pollsOf, pollsTopic, resultsOf, votesText } from './polls.js';

const { name } = await manifest();
document.title = name;

const myId = await me();

// ---- The polls ----

function howItGoes(poll) {
	const leaders = leadersOf(poll);
	if (leaders.length === 0) return poll.isClosed ? translate('nobody_did_vote') : translate('no_votes_yet');
	const [{ option, voters }] = leaders;
	const each = votesText(voters.length);
	if (leaders.length > 1) return translate('tied_answers', { count: leaders.length, votes: each });
	return poll.isClosed ? translate('won_with', { answer: optionText(poll, option), votes: each }) : translate('winning_with', { answer: optionText(poll, option), votes: each });
}

async function PollList(props, context) {
	const { $h, $theme } = context;
	const { polls } = await pollsOf(context);

	const myPart = poll =>
		optionsVotedBy(poll, myId).length > 0 ? translate('you_voted') : $h`<span class="text-color-primary">${translate('to_vote')}</span>`;

	const row = poll => $h`
		<li key=${poll.hash}>
			<a href=${`/poll/${poll.hash}/`} class="item-link item-content">
				<div class="item-inner">
					<div class="item-title">
						${poll.question}
						<div class="item-footer">${howItGoes(poll)}</div>
					</div>
					${!poll.isClosed && !readOnly && $h`<div class="item-after">${myPart(poll)}</div>`}
				</div>
			</a>
		</li>`;

	const section = (id, title, ofSection) =>
		ofSection.length > 0 &&
		$h`<div key=${id}>
			<div class="block-title">${title}</div>
			<div class=${`list list-strong inset list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`}><ul id=${id}>${ofSection.map(row)}</ul></div>
		</div>`;

	return () => $h`
		<div class="page" data-name="polls">
			<div class=${firstNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && $h`<div class="right"><a href="/poll/new/" class="link icon-only" id="add-button" aria-label=${translate('add')}><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			$h`<div class="fab fab-right-bottom">
				<a href="/poll/new/" id="add-button" aria-label=${translate('add')}><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content">
				${section('open-polls', translate('open_polls'), polls.value.filter(poll => !poll.isClosed))}
				${section('closed-polls', translate('closed_polls'), polls.value.filter(poll => poll.isClosed))}
				${polls.value.length === 0 &&
				emptyScreen($h, { id: 'empty', iosIcon: 'chart_bar_alt_fill', mdIcon: 'how_to_vote', text: readOnly ? translate('empty_to_look_at') : translate('empty') })}
			</div>
		</div>`;
}

// ---- One poll ----

const timesOf = ({ start, end }) => (start && end ? `${start} – ${end}` : (start ?? translate('all_day_inside')));

const listed = new Intl.ListFormat(language);

async function Poll(props, context) {
	const { $h, $el, $ref, $theme } = context;
	const { polls } = await pollsOf(context);
	const { profiles } = await profilesOf(context);
	const current = () => polls.value.find(({ hash }) => hash === props.poll);

	// ---- Voting ----

	const boxes = () => [...($el.value?.[0]?.querySelectorAll('#options input') ?? [])];
	let votesWritten = 0;
	const vote = async () => {
		// What the boxes say, and not the votes: what was ticked a moment ago may
		// not have come back yet, and this vote takes the place of that one.
		const options = boxes().filter(box => box.checked).map(box => Number(box.value));
		const thisVote = ++votesWritten;
		await offerToIntroduceMyself();
		if (await write(pollsTopic, 'vote', { poll: props.poll, options })) return;
		// Refused, the redraw sees no change and leaves the boxes. A later vote
		// has them all, and answers for them.
		if (thisVote !== votesWritten || !current()) return;
		const saved = optionsVotedBy(current(), myId);
		for (const box of boxes()) box.checked = saved.includes(Number(box.value));
	};

	// ---- What only its author may ----

	// Closing names the votes that count, which would be the one before.
	const isMyVoteOnItsWay = () => {
		const ticked = boxes().filter(box => box.checked).map(box => Number(box.value));
		return String(ticked) !== String([...optionsVotedBy(current(), myId)].sort((one, other) => one - other));
	};

	const askToClose = () => {
		if (isMyVoteOnItsWay()) return toast(translate('vote_on_its_way'));
		confirmDestructive({
			title: translate('close_poll_title'),
			text: translate('close_poll_text'),
			action: translate('close_it'),
			onConfirm: async () => {
				const poll = current();
				if (poll) await write(pollsTopic, 'close-poll', { poll: poll.hash, votes: poll.votes.map(({ hash }) => hash) });
			},
		});
	};

	const askToRemove = poll =>
		confirmDestructive({
			title: translate('remove_poll_title'),
			text: translate('remove_poll_text', { question: escaped(poll.question) }),
			action: translate('remove'),
			onConfirm: async () => {
				if (await write(pollsTopic, 'remove-poll', { poll: poll.hash })) leaveIfStillHere(context);
			},
		});

	// ---- The days, in the person's other tools ----

	const myEvents = $ref(null);
	const isAskingForEvents = $ref(false);
	const lookAtMyDays = async poll => {
		if (isAskingForEvents.value) return;
		isAskingForEvents.value = true;
		const days = [...poll.options].sort();
		let results = [];
		try {
			results = await callAll('events', { from: days[0], to: days.at(-1) });
		} catch (error) {
			console.warn(error);
		}
		isAskingForEvents.value = false;
		const answers = results.filter(({ output }) => output);
		if (answers.length === 0) return toast(translate('no_tool_could_say'));
		myEvents.value = answers.flatMap(({ tool, output }) => output.events.map(event => ({ ...event, from: tool.name })));
	};

	const daysInMyCalendar = $ref([]);
	const isAddingToCalendar = $ref(false);
	const addToMyCalendar = async (poll, day) => {
		if (isAddingToCalendar.value) return;
		isAddingToCalendar.value = true;
		try {
			await callOne('add-event', { title: poll.question.trim(), day });
			daysInMyCalendar.value = [...daysInMyCalendar.value, day];
		} catch (error) {
			console.warn(error);
			toast(translate('no_tool_took_it'));
		}
		isAddingToCalendar.value = false;
	};

	const eventsOn = day => {
		const ofDay = myEvents.value.filter(event => event.day === day).map(event => `${event.title}, ${timesOf(event)} (${event.from})`);
		return $h`
			<div class="margin-top-half">
				${(ofDay.length > 0 ? ofDay : [translate('nothing_on_that_day')]).map((text, index) => $h`<div class="item-footer" key=${index}>${text}</div>`)}
			</div>`;
	};

	// ---- Drawing ----

	const votersOf = voters => $h`
		<div class="voters display-flex align-items-center">
			${voters.slice(0, 5).map(person => avatarOf($h, profiles.value, person))}
			<span class="item-footer">${listed.format(voters.map(person => nameOf(profiles.value, person)))}</span>
		</div>`;

	const result = (poll, { option, voters }) => $h`
		<div class="item-inner">
			<div class="item-title-row">
				<div class="item-title">${optionTitle(poll, option)}</div>
				<div class="item-after">${voters.length}</div>
			</div>
			<div class="progressbar margin-vertical-half" data-progress=${(100 * voters.length) / Math.max(1, peopleWhoVoted(poll).length)}></div>
			${voters.length > 0 && votersOf(voters)}
			${myEvents.value && !poll.isClosed && eventsOn(option)}
		</div>`;

	const optionToVote = (poll, ofOption) => {
		const type = poll.allowsSeveral ? 'checkbox' : 'radio';
		return $h`
			<li key=${ofOption.index}>
				<label class=${`item-${type} item-content`}>
					<input type=${type} name="option" value=${ofOption.index} checked=${optionsVotedBy(poll, myId).includes(ofOption.index)} @change=${vote} />
					<i class=${`icon icon-${type}`}></i>
					${result(poll, ofOption)}
				</label>
			</li>`;
	};

	const winner = (poll, { option, voters }, isEven) => $h`
		<li key=${option}>
			<div class="item-content">
				<div class="item-media">${$theme.ios ? $h`<i class="icon f7-icons text-color-primary">rosette</i>` : $h`<i class="icon material-icons text-color-primary">emoji_events</i>`}</div>
				<div class="item-inner"><div class="item-title">
					<b>${optionTitle(poll, option)}</b>
					<div class="item-footer">${isEven ? translate('tied_with_votes', { votes: votesText(voters.length) }) : translate('won_with_votes', { votes: votesText(voters.length) })}</div>
				</div></div>
			</div>
		</li>`;

	const actionButton = ({ id, text, isOff, onTap }) =>
		$theme.ios
			? $h`<div class="list list-strong inset" key=${id}><ul><li><a href="#" class=${`list-button ${isOff ? 'disabled' : ''}`} id=${id} @click.prevent=${onTap}>${text}</a></li></ul></div>`
			: $h`<div class="block" key=${id}><a href="#" class=${`button button-tonal button-round button-large ${isOff ? 'disabled' : ''}`} id=${id} @click.prevent=${onTap}>${text}</a></div>`;

	const calendarButton = (poll, day) => {
		const isThere = daysInMyCalendar.value.includes(day);
		return actionButton({
			id: `add-${day}`,
			text: isThere ? translate('on_your_calendar') : addDayText(day),
			isOff: isThere || isAddingToCalendar.value,
			onTap: () => addToMyCalendar(poll, day),
		});
	};

	const openPoll = poll => $h`
		<div key="open">
			<div class="block-title">${poll.allowsSeveral ? translate('choose_several') : translate('choose_one')}</div>
			<div class="list media-list list-strong inset list-dividers-ios"><ul id="options">${resultsOf(poll).map(ofOption => optionToVote(poll, ofOption))}</ul></div>
			${poll.kind === 'days' && !readOnly && !myEvents.value && actionButton({ id: 'look-at-my-days', text: translate('look_at_my_days'), isOff: isAskingForEvents.value, onTap: () => lookAtMyDays(poll) })}
			${poll.author === myId && actionButton({ id: 'poll-close', text: translate('close_poll'), onTap: askToClose })}
		</div>`;

	const closedPoll = poll => {
		const winners = leadersOf(poll);
		return $h`
		<div key="closed">
			${winners.length > 0 && $h`<div class="list list-strong inset list-dividers-ios"><ul id="winners">${winners.map(one => winner(poll, one, winners.length > 1))}</ul></div>`}
			${poll.kind === 'days' && !readOnly && winners.map(({ option }) => calendarButton(poll, option))}
			<div class="block-title">${translate('all_votes')}</div>
			<div class="list media-list list-strong inset list-dividers-ios"><ul id="results">
				${resultsOf(poll).map(ofOption => $h`<li key=${ofOption.index}><div class="item-content">${result(poll, ofOption)}</div></li>`)}
			</ul></div>
		</div>`;
	};

	const about = poll => {
		const count = peopleWhoVoted(poll).length;
		const turnout = count === 0 ? translate('nobody_voted') : translate('people_voted', { count });
		return translate('asked_by', { name: nameOf(profiles.value, poll.author), turnout });
	};

	return () => {
		const poll = current();
		return $h`
		<div class="page" data-name="poll">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${poll?.question}</div>
					${poll?.author === myId &&
					$h`<div class="right">
						<a href="#" class="link icon-only" id="poll-remove" aria-label=${translate('remove')} @click.prevent=${() => askToRemove(poll)}>
							<i class="icon f7-icons if-not-md">trash</i>
							<i class="icon material-icons md-only">delete</i>
						</a>
					</div>`}
				</div>
			</div>
			<div class="page-content">
				${poll
					? $h`<div key="poll">
						<div class="block-title block-title-large detail-title" id="poll-title">${poll.question}</div>
						<div class="block" id="about">${about(poll)}</div>
						${poll.isClosed ? closedPoll(poll) : openPoll(poll)}
					</div>`
					: emptyScreen($h, { id: 'removed', iosIcon: 'trash', mdIcon: 'delete_outline', text: translate('poll_gone') })}
			</div>
		</div>`;
	};
}

startApp({
	colors: { primary: '#9c36b5' },
	routes: [
		{ path: '/', component: PollList },
		{ path: '/poll/new/', popup: { component: NewPoll } },
		{ path: '/poll/:poll/', component: Poll },
	],
});

refreshMyProfile();
