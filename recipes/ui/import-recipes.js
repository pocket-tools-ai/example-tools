import * as api from './__api.js';
import { emptyScreen, navbarClass, saveClass, toast } from './lib/screens.js';
import { peopleText, recipesTopic } from './recipes.js';

// What the app says when the person does not let it.
const NO_TOOL_ANSWERS = 'no other tool answers this';

/** The recipe book this one was cloned from, for whoever cloned it. Missing in an app from before it. */
const original = (await api.clonedFrom?.()) ?? null;

async function recipesOfOriginal() {
	const recipes = [];
	let from = 0;
	while (from !== undefined) {
		const part = await api.callOne('export-recipe-book', { from }, { tool: original });
		recipes.push(...part.recipes);
		from = part.next;
	}
	return recipes;
}

/** What the empty book offers in a clone. */
export function importButton($h, { $f7router }) {
	if (!original) return '';
	const askWhatThereIs = async () => {
		let recipes;
		try {
			// The app asks the person in the middle of it, over the page.
			recipes = await recipesOfOriginal();
		} catch (error) {
			console.warn(error);
			if (error.message !== NO_TOOL_ANSWERS) toast('No s’han pogut llegir les receptes de l’altra eina');
			return;
		}
		if (recipes.length === 0) return toast('L’altra eina no té cap recepta');
		$f7router.navigate('/import/', { props: { found: recipes } });
	};
	return $h`<a href="#" class="button button-tonal button-round margin-top" id="import" @click.prevent=${askWhatThereIs}>Importa receptes</a>`;
}

async function writeRecipe({ photo, ...recipe }) {
	const blobs = photo ? [await api.storeBlob(photo, 'image/jpeg', { topic: recipesTopic })] : [];
	await api.createOperation(recipesTopic, 'add-recipe', recipe, { blobs });
}

export function ImportRecipes(props, context) {
	const { $h, $f7router, $ref, $theme, $onBeforeUnmount } = context;
	// Its link opens it with none.
	const found = props.found ?? [];
	const byTitle = [...found].sort((a, b) => a.title.localeCompare(b.title, 'ca'));
	const chosen = $ref(found);
	const isImporting = $ref(false);
	const canImport = () => chosen.value.length > 0 && !isImporting.value;

	let left = false;
	const leave = () => {
		if (!left) $f7router.back();
		left = true;
	};
	$onBeforeUnmount(() => (left = true));

	const choose = (recipe, isChosen) => (chosen.value = found.filter(one => (one === recipe ? isChosen : chosen.value.includes(one))));

	const importChosen = async () => {
		if (!canImport()) return;
		isImporting.value = true;
		try {
			// What is written is no longer chosen, so trying again after a failure writes only the rest.
			for (const recipe of chosen.value) {
				await writeRecipe(recipe);
				choose(recipe, false);
			}
			leave();
		} catch (error) {
			console.warn(error);
			toast('No s’han pogut importar totes');
		}
		isImporting.value = false;
	};

	const recipeRow = (recipe, index) => $h`
		<li key=${`recipe-${index}`}>
			<label class="item-checkbox item-checkbox-icon-start item-content">
				<input type="checkbox" checked=${chosen.value.includes(recipe)} disabled=${isImporting.value} @change=${event => choose(recipe, event.target.checked)} />
				<i class="icon icon-checkbox"></i>
				<div class="item-inner"><div class="item-title">${recipe.title}<div class="item-footer">${peopleText(recipe.servings)}</div></div></div>
			</label>
		</li>`;

	return () => $h`
		<div class="popup" id="import-recipes">
			<div class="view">
				<div class="page">
					<div class=${navbarClass}>
						<div class="navbar-bg"></div>
						<div class="navbar-inner">
							<div class="left">
								<a href="#" class="link" id="import-cancel" aria-label="Cancel·la" @click.prevent=${leave}>
									${$theme.ios ? 'Cancel·la' : $h`<i class="icon material-icons">close</i>`}
								</a>
							</div>
							<div class="title">Importa receptes</div>
							<div class="right"><a href="#" class=${saveClass(canImport())} id="import-chosen" @click.prevent=${importChosen}><b>Importa</b></a></div>
						</div>
					</div>
					<div class="page-content">
						${found.length > 0
							? $h`<div key="found" class="list list-strong-ios inset-ios list-dividers-ios"><ul id="found">${byTitle.map(recipeRow)}</ul></div>`
							: emptyScreen($h, { id: 'nothing-found', iosIcon: 'book', mdIcon: 'menu_book', text: 'No hi ha res per importar.' })}
					</div>
				</div>
			</div>
		</div>`;
}
