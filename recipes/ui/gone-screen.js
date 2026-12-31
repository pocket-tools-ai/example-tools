import { translate } from './__api.js';
import { emptyScreen } from './lib/screens.js';

/** For a link to a recipe that is not there any more. */
export const goneScreen = $h =>
	emptyScreen($h, { id: 'removed', iosIcon: 'trash', mdIcon: 'delete_outline', text: translate('recipe_gone') });
