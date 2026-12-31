import * as api from '../__api.js';
import { toast } from './screens.js';

// What the app says when the person does not let it.
const NO_TOOL_ANSWERS = 'no other tool answers this';

/**
 * The first time that whoever cloned this tool opens it, asks the tool it was
 * cloned from for what it had, with its function `exportName`, and gives each
 * part of the answer to `writePart`, to write it here. The app asks the person
 * first. Otherwise there is no original, and nothing happens.
 */
export async function importFromOriginalWith(exportName, writePart) {
	// Missing in an app from before it.
	const original = await api.clonedFrom?.();
	if (!original) return;
	const askFrom = from => api.callOne(exportName, from === undefined ? {} : { from }, { tool: original });
	let part;
	try {
		part = await askFrom();
	} catch (error) {
		console.warn(error);
		if (error.message !== NO_TOOL_ANSWERS) toast('No s’han pogut portar les dades de l’altra eina');
		return;
	}
	const waiting = window.Framework7.instance.dialog.preloader('Portant les dades de l’altra eina').open();
	try {
		await writePart(part);
		while (part.next !== undefined) {
			part = await askFrom(part.next);
			await writePart(part);
		}
	} catch (error) {
		console.warn(error);
		toast('No s’han pogut portar totes les dades');
	}
	waiting.close();
}
