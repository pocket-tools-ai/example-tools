import { language, manifest, me, offerApp, readOnly, translate } from './__api.js';
import { bringIn } from './bring-in.js';
import { Game } from './game.js';
import { followGames, gamesOfOthersNow, startHosting } from './live.js';
import { avatarOf, introduceMyself, nameOf, profilesOf, refreshMyProfile } from './lib/profiles.js';
import {
	confirmDestructive,
	detailNavbarClass,
	emptyScreen,
	escaped,
	firstNavbarClass,
	leaveIfStillHere,
	startApp,
	write,
} from './lib/screens.js';
import { QuizForm } from './quiz-form.js';
import { nameOnItsOwn, pointsText, quizzesOf, quizzesTopic, rankingOf } from './quizzes.js';

const { name } = await manifest();
document.title = name;

const myId = await me();

const questionsText = count => translate('questions_count', { count });

// ---- The games being played now, and being invited to them ----

const isInAGameOrAForm = () =>
	app.views.main.router.currentRoute.path.startsWith('/game/') || document.querySelector('#quiz-form') !== null;

const invitedTo = new Set();
let invitation = null;

function inviteToGames(profiles) {
	const games = gamesOfOthersNow();
	if (invitation && !games.some(({ id }) => id === invitation.game)) {
		invitation.dialog.close();
		invitation = null;
	}
	const game = games.find(({ id }) => !invitedTo.has(id));
	if (!game || invitation || isInAGameOrAForm()) return;
	invitedTo.add(game.id);
	const answer = isJoining => {
		invitation = null;
		if (isJoining) app.views.main.router.navigate(`/game/${game.id}/`);
	};
	const dialog = app.dialog.create({
		title: translate('want_to_play_title'),
		text: translate('quiz_with', { title: escaped(game.title), name: escaped(nameOf(profiles, game.host)) }),
		buttons: [
			{ text: translate('not_now'), onClick: () => answer(false) },
			{ text: translate('play'), strong: true, onClick: () => answer(true) },
		],
	});
	invitation = { game: game.id, dialog };
	dialog.open();
}

// ---- The quizzes: this page stays under every other ----

async function QuizList(props, context) {
	const { $h, $theme, $update, $onMounted, $onBeforeUnmount } = context;
	const { quizzes } = await quizzesOf(context);
	const { profiles } = await profilesOf(context);

	let stopFollowing = () => {};
	let gamesShown = '';
	$onMounted(() => {
		stopFollowing = followGames(() => {
			inviteToGames(profiles.value);
			const gamesNow = JSON.stringify(gamesOfOthersNow().map(({ id, players }) => [id, players.size]));
			if (gamesNow !== gamesShown) $update();
			gamesShown = gamesNow;
		});
	});
	$onBeforeUnmount(() => stopFollowing());

	const row = ({ key, address, title, details }) => $h`
		<li key=${key}>
			<a href=${address} class="item-link item-content">
				<div class="item-inner">
					<div class="item-title">
						${title}
						<div class="item-footer">${details}</div>
					</div>
				</div>
			</a>
		</li>`;
	const list = (id, rows) => $h`
		<div class=${`list list-strong inset list-dividers-ios ${$theme.md ? 'no-chevron' : ''}`} key=${id}><ul id=${id}>${rows.map(row)}</ul></div>`;

	return () => {
		const games = gamesOfOthersNow().map(({ id, title, host, players }) => ({
			key: id,
			address: `/game/${id}/`,
			title,
			details: `${translate('with_host', { name: nameOf(profiles.value, host) })} · ${translate('players', { count: players.size })}`,
		}));
		const written = quizzes.value.map(({ hash, title, author, questions }) => ({
			key: hash,
			address: `/quiz/${hash}/`,
			title,
			details: `${questionsText(questions.length)} · ${translate('made_by', { name: nameOf(profiles.value, author) })}`,
		}));
		return $h`
		<div class="page" data-name="quizzes">
			<div class=${firstNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="title">${name}</div>
					${$theme.ios && $h`<div class="right"><a href="/quiz/new/" class="link icon-only" id="add-button" aria-label=${translate('add')}><i class="icon f7-icons">plus</i></a></div>`}
					${$theme.ios && $h`<div class="title-large"><div class="title-large-text">${name}</div></div>`}
				</div>
			</div>
			${$theme.md &&
			$h`<div class="fab fab-right-bottom">
				<a href="/quiz/new/" id="add-button" aria-label=${translate('add')}><i class="icon material-icons">add</i></a>
			</div>`}
			<div class="page-content">
				${games.length > 0 && $h`<div key="games"><div class="block-title">${translate('being_played')}</div>${list('games', games)}</div>`}
				${games.length > 0 && written.length > 0 && $h`<div class="block-title" key="written-title">${translate('all_quizzes')}</div>`}
				${written.length > 0 && list('quizzes', written)}
				${written.length === 0 &&
				games.length === 0 &&
				emptyScreen($h, { id: 'empty', iosIcon: 'question_circle', mdIcon: 'quiz', text: readOnly ? translate('empty_to_look_at') : translate('empty') })}
			</div>
		</div>`;
	};
}

// ---- One quiz, and how its games ended ----

const listed = new Intl.ListFormat(language);

async function Quiz(props, context) {
	const { $h, $f7router, $theme } = context;
	const { quizzes } = await quizzesOf(context);
	const { profiles } = await profilesOf(context);

	let isStarting = false;
	const start = async quiz => {
		if (readOnly) return offerApp();
		if (isStarting) return;
		isStarting = true;
		if (await introduceMyself()) $f7router.navigate(`/game/${startHosting(quiz)}/`);
		isStarting = false;
	};

	const askToRemove = quiz =>
		confirmDestructive({
			title: translate('remove_quiz_title'),
			text: translate('remove_quiz_text', { title: escaped(quiz.title) }),
			action: translate('remove'),
			onConfirm: async () => {
				if (await write(quizzesTopic, 'remove-quiz', { quiz: quiz.hash })) leaveIfStillHere(context);
			},
		});

	const questionRow = ({ text, answers, right }, index) => $h`
		<li key=${index}>
			<div class="item-content"><div class="item-inner"><div class="item-title">
				${text}
				<div class="item-footer">${answers[right]}</div>
			</div></div></div>
		</li>`;

	const resultRow = ({ hash, scores }) => {
		const ranking = rankingOf(scores);
		const winners = ranking.filter(({ place }) => place === 1);
		const others = ranking.filter(({ place }) => place > 1);
		const nameAndPoints = ({ player, points }) => `${nameOf(profiles.value, player)} (${points.toLocaleString(language)})`;
		return $h`
			<li key=${hash}>
				<div class="item-content">
					<div class="item-media">${avatarOf($h, profiles.value, winners[0].player)}</div>
					<div class="item-inner"><div class="item-title">
						${listed.format(winners.map(({ player }, index) => (index === 0 ? nameOnItsOwn : nameOf)(profiles.value, player)))}, ${pointsText(winners[0].points)}
						${others.length > 0 && $h`<div class="item-footer">${others.map(nameAndPoints).join(', ')}</div>`}
					</div></div>
				</div>
			</li>`;
	};

	const rows = (id, title, all) => $h`
		<div key=${id}>
			<div class="block-title">${title}</div>
			<div class="list list-strong inset list-dividers-ios"><ul id=${id}>${all}</ul></div>
		</div>`;

	return () => {
		const quiz = quizzes.value.find(({ hash }) => hash === props.quiz);
		const isMine = quiz?.author === myId;
		return $h`
		<div class="page" data-name="quiz">
			<div class=${detailNavbarClass}>
				<div class="navbar-bg"></div>
				<div class="navbar-inner">
					<div class="left"><a href="#" class="link back" aria-label=${translate('back')}><i class="icon icon-back"></i></a></div>
					<div class="title">${quiz?.title}</div>
					${isMine &&
					$h`<div class="right">
						${$theme.ios
							? $h`<a href=${`/quiz/${quiz.hash}/edit/`} class="link" id="quiz-edit">${translate('edit')}</a>`
							: $h`<a href=${`/quiz/${quiz.hash}/edit/`} class="link icon-only" id="quiz-edit" aria-label=${translate('edit')}><i class="icon material-icons">edit</i></a>
								<a href="#" class="link icon-only" id="quiz-remove" aria-label=${translate('remove')} @click.prevent=${() => askToRemove(quiz)}><i class="icon material-icons">delete</i></a>`}
					</div>`}
				</div>
			</div>
			<div class="page-content">
				${quiz
					? $h`<div key="quiz">
						<div class="block-title block-title-large detail-title" id="quiz-name">${quiz.title}</div>
						<div class="block" id="about">${translate('about_quiz', { questions: questionsText(quiz.questions.length), name: nameOf(profiles.value, quiz.author) })}</div>
						<div class="block">
							<a href="#" class="button button-fill button-round button-large" id="quiz-start" @click.prevent=${() => start(quiz)}>${translate('start_quiz')}</a>
							<div class="block-footer">${translate('how_it_is_played')}</div>
						</div>
						${quiz.results.length > 0 && rows('results', translate('who_won'), quiz.results.map(resultRow))}
						${isMine && rows('questions', translate('questions'), quiz.questions.map(questionRow))}
						${isMine && $h`<div class="block-footer padding-horizontal" key="only-you">${translate('others_can_not_see')}</div>`}
						${isMine &&
						$theme.ios &&
						$h`<div class="list list-strong inset" key="remove"><ul>
							<li><a href="#" class="list-button color-red" id="quiz-remove" @click.prevent=${() => askToRemove(quiz)}>${translate('remove')}</a></li>
						</ul></div>`}
					</div>`
					: emptyScreen($h, { id: 'removed', iosIcon: 'trash', mdIcon: 'delete_outline', text: translate('quiz_gone') })}
			</div>
		</div>`;
	};
}

const app = startApp({
	colors: { primary: '#a81a8c' },
	routes: [
		{ path: '/', component: QuizList },
		{ path: '/quiz/new/', popup: { component: QuizForm } },
		{ path: '/quiz/:quiz/', component: Quiz },
		{ path: '/quiz/:quiz/edit/', popup: { component: QuizForm } },
		{ path: '/game/:game/', component: Game },
	],
});

bringIn();
refreshMyProfile();
