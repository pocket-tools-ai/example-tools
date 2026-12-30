import * as api from '../__api.js';
import { toast } from './screens.js';

// `author` is missing in an app from before it.
const isMine = async () => !api.readOnly && Boolean(api.author) && (await api.author()) === (await api.me());

/** Whether nobody has written anything in the topic. */
export const isTopicEmpty = async topicId => (await api.allLogsForTopic(topicId)).every(({ length }) => length === 0);

/**
 * A clone starts empty. The first times whoever cloned it opens it, this
 * asks the tool it was cloned from for what it had, with the function
 * `exportName`, which the two of them have: the app asks the person whether to
 * let it, and which one if there are several. `writeAll(part)` writes here each
 * part of the answer. Nothing happens if there is something here already, if no
 * other tool has the function, or to whoever was invited to the tool.
 */
export async function bringInFromTheOriginal({ exportName, isEmpty, writeAll }) {
	if (!(await isMine()) || !(await isEmpty())) return;
	let part;
	try {
		part = await api.callOne(exportName);
	} catch (error) {
		// No other tool has it, or the person does not want to.
		console.warn(error);
		return;
	}
	// Something may have been written here while the app asked.
	if (!(await isEmpty())) return;
	const waiting = window.Framework7.instance.dialog.preloader('Portant les dades de l’altra eina').open();
	try {
		await writeAll(part);
		while (part.next !== undefined) {
			part = await api.callOne(exportName, { from: part.next });
			await writeAll(part);
		}
	} catch (error) {
		console.warn(error);
		toast('No s’han pogut portar totes les dades');
	}
	waiting.close();
}
