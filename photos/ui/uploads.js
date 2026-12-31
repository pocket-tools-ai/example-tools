/* global Framework7 */
// Photos on their way to an album, one at a time, whatever page is open.
import { createOperation, storeBlob, translate } from './__api.js';
import { redrawAlbums } from './albums.js';
import { takenAt } from './days.js';
import { toast } from './lib/screens.js';
import { smallerJpegOf, thumbnailJpegOf } from './pictures.js';

const uploadsByAlbum = new Map();

/** `{ files, done }`, `done` being how many are finished, or nothing if none is on its way. */
export const uploadTo = topicId => uploadsByAlbum.get(topicId);

async function addPhoto(topicId, file) {
	let picture;
	try {
		picture = await createImageBitmap(file);
	} catch (error) {
		console.warn(error);
		return 'unreadable';
	}
	try {
		const inAlbum = { topic: topicId };
		const photo = await storeBlob(await smallerJpegOf(picture), 'image/jpeg', inAlbum);
		const thumbnail = await storeBlob(await thumbnailJpegOf(picture), 'image/jpeg', inAlbum);
		await createOperation(topicId, 'add-photo', { taken: await takenAt(file) }, { blobs: [photo, thumbnail] });
		return 'added';
	} catch (error) {
		console.warn(error);
		return 'failed';
	} finally {
		picture.close();
	}
}

export async function addPhotos(topicId, files) {
	if (files.length === 0) return;
	const current = uploadsByAlbum.get(topicId);
	if (current) {
		current.files.push(...files);
		return redrawAlbums();
	}
	const upload = { files: [...files], done: 0 };
	uploadsByAlbum.set(topicId, upload);
	const filesThat = { added: [], failed: [], unreadable: [] };
	for (; upload.done < upload.files.length; upload.done++) {
		redrawAlbums();
		const file = upload.files[upload.done];
		filesThat[await addPhoto(topicId, file)].push(file);
	}
	uploadsByAlbum.delete(topicId);
	redrawAlbums();
	if (filesThat.unreadable.length > 0) sayTheyCannotBeRead(filesThat.unreadable.length);
	if (filesThat.failed.length > 0) offerToTryAgain(topicId, filesThat.failed);
}

const sayTheyCannotBeRead = count => toast(translate('photos_not_opened', { count }));

const offerToTryAgain = (topicId, files) =>
	Framework7.instance.dialog
		.create({
			title: translate('photos_not_added', { count: files.length }),
			text: translate('try_again_question'),
			buttons: [
				{ text: translate('not_now') },
				{ text: translate('try_again'), strong: true, onClick: () => addPhotos(topicId, files) },
			],
		})
		.open();
