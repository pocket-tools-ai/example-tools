import { language } from './__api.js';

const euros = new Intl.NumberFormat(language, { style: 'currency', currency: 'EUR' });

export const shownMoney = cents => euros.format(cents / 100);

const isCommaDecimal = euros.format(1.5).includes(',');

export const typedMoney = cents => (isCommaDecimal ? (cents / 100).toFixed(2).replace('.', ',') : (cents / 100).toFixed(2));

const withCommaDecimals = typed => (isCommaDecimal ? typed : typed.replace(/[.,]/g, mark => (mark === '.' ? ',' : '.')));

/**
 * The cents in what someone typed, such as `12,5` or `1.234,50`, or `null`: with
 * the marks the other way round where decimals take a point. Some keyboards only
 * have one of the two for the decimals.
 */
export function centsFrom(typed) {
	const text = withCommaDecimals(typed.replace(/[\s€]/g, ''));
	const isWithComma = /^(\d+|\d{1,3}(\.\d{3})+)?(,\d{0,2})?$/.test(text);
	const isWithPoint = /^\d*\.\d{0,2}$/.test(text);
	if (!isWithComma && !isWithPoint) return null;
	const number = isWithComma ? text.replaceAll('.', '').replace(',', '.') : text;
	const cents = Math.round(Number(number) * 100);
	return cents >= 1 && cents <= 99999999 ? cents : null;
}
