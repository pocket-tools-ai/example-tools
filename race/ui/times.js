import { language, translate } from './__api.js';

const decimalMark = new Intl.NumberFormat(language).formatToParts(1.5).find(({ type }) => type === 'decimal').value;

/** `24.31`, or `1:04.31` from a minute on. */
export function timeText(ms) {
	const hundredths = Math.floor(ms / 10);
	const minutes = Math.floor(hundredths / 6000);
	const seconds = String(Math.floor(hundredths / 100) % 60);
	const rest = String(hundredths % 100).padStart(2, '0');
	return minutes > 0 ? `${minutes}:${seconds.padStart(2, '0')}${decimalMark}${rest}` : `${seconds}${decimalMark}${rest}`;
}

/** `−0.42` when it is faster, and `+0.42` when it is slower. */
export const differenceText = ms => `${ms < 0 ? '−' : '+'}${timeText(Math.abs(ms))}`;

const ordinals = new Intl.PluralRules(language, { type: 'ordinal' });

/** `1st`, `2nd`, `3rd`, `4th`. */
export const placeText = place => translate(`place_${ordinals.select(place)}`, { place });
