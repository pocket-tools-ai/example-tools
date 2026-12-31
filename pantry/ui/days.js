import { language, translate } from './__api.js';

// Days are text, `2026-03-14`: they sort and compare as they are, and no time
// zone moves them. A Date is only for the screen, at noon, so a change of hour
// never lands on another day.
const dateOf = day => new Date(`${day}T12:00:00`);

const dayOf = date =>
	[date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');

const today = () => dayOf(new Date());

const daysUntil = day => Math.round((dateOf(day) - dateOf(today())) / 864e5);

const DAYS_THAT_ARE_SOON = 3;
export const isPast = day => daysUntil(day) < 0;
export const isSoonOrPast = day => daysUntil(day) <= DAYS_THAT_ARE_SOON;

// Without the year, it is the nearest day of that name. Catalan says `el 14 de
// març`, but `l’1 de març` and `l’11`.
function onDay(day) {
	const isWithinTenMonths = Math.abs(daysUntil(day)) < 300;
	const shown = dateOf(day).toLocaleDateString(language, { day: 'numeric', month: 'long', ...(!isWithinTenMonths && { year: 'numeric' }) });
	return ['01', '11'].includes(day.slice(-2)) ? translate('on_day_with_vowel', { day: shown }) : translate('on_day', { day: shown });
}

export function expiryText(day) {
	const days = daysUntil(day);
	if (days < -30) return translate('expired_on', { day: onDay(day) });
	if (days < -1) return translate('expired_days_ago', { count: -days });
	if (days === -1) return translate('expired_yesterday');
	if (days === 0) return translate('expires_today');
	if (days === 1) return translate('expires_tomorrow');
	if (days < 7) return translate('expires_in_days', { count: days });
	return translate('expires_on', { day: onDay(day) });
}
