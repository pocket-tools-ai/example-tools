import { language } from './__api.js';

const MOST = 100000;

const isCommaDecimal = new Intl.NumberFormat(language).format(1.5).includes(',');

/**
 * From what someone typed, `1,5` or `1.5`: `undefined` for nothing, and `NaN` for
 * what is no quantity. `1.500` is a thousand and a half where decimals take a
 * comma, and so is `1,500` where they take a point.
 */
export function quantityFrom(typed) {
	const thousands = isCommaDecimal ? '.' : ',';
	const hasThousands = (isCommaDecimal ? /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/ : /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/).test(typed.trim());
	const text = (hasThousands ? typed.replaceAll(thousands, '') : typed).trim().replace(',', '.');
	if (text === '') return undefined;
	const quantity = /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
	return quantity > 0 && quantity <= MOST ? quantity : NaN;
}

export const quantityToType = quantity => (quantity === undefined ? '' : isCommaDecimal ? String(quantity).replace('.', ',') : String(quantity));

export const amountText = ({ quantity, unit }) =>
	[quantity?.toLocaleString(language, { maximumFractionDigits: 3 }), unit].filter(Boolean).join(' ');

// Nobody weighs 333.33 g.
const roundedToCook = quantity => (quantity < 1000 ? Number(quantity.toPrecision(3)) : Math.round(quantity));

/** The ingredients of a recipe for as many people as `servings`. */
export function ingredientsFor(servings, recipe) {
	if (servings === recipe.servings) return recipe.ingredients;
	return recipe.ingredients.map(({ quantity, ...ingredient }) =>
		quantity === undefined ? ingredient : { ...ingredient, quantity: roundedToCook((quantity * servings) / recipe.servings) },
	);
}
