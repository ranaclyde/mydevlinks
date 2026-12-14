import type { Link } from './links';

/** Días que un enlace conserva el sello "Nuevo". */
export const NEW_DAYS = 14;
/** Rangos del filtro "Agregado". */
export const ADDED_RANGES = ['week', 'month'] as const;
export type AddedRange = (typeof ADDED_RANGES)[number];
/** Días que abarca cada rango. */
export const ADDED_DAYS: Record<AddedRange, number> = { week: 7, month: 30 };

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(date: string): number {
	return Date.parse(`${date}T00:00:00Z`);
}

/** Días enteros entre dos fechas `YYYY-MM-DD`, contados en UTC. */
export function ageInDays(addedAt: string, today: string): number {
	return Math.round((utcDay(today) - utcDay(addedAt)) / DAY_MS);
}

export function isNew(addedAt: string, today: string): boolean {
	return ageInDays(addedAt, today) < NEW_DAYS;
}

/** Más recientes primero; a igual fecha, por nombre. */
export function sortByRecent<T extends { name: string; addedAt?: string }>(items: T[]): T[] {
	return [...items].sort(
		(a, b) =>
			(b.addedAt ?? '').localeCompare(a.addedAt ?? '') || a.name.localeCompare(b.name, 'es'),
	);
}

/**
 * Enlaces agregados hasta `days` días antes de la fecha más reciente (inclusive), hasta `max`,
 * agrupados por fecha de la más nueva a la más antigua.
 */
export function latestBatch(links: Link[], days = 7, max = 9): { date: string; links: Link[] }[] {
	if (links.length === 0) return [];
	const latest = links.reduce((top, link) => (link.addedAt > top ? link.addedAt : top), '');
	const recent = sortByRecent(links.filter((link) => ageInDays(link.addedAt, latest) <= days)).slice(
		0,
		max,
	);
	const groups: { date: string; links: Link[] }[] = [];
	for (const link of recent) {
		const last = groups[groups.length - 1];
		if (last?.date === link.addedAt) last.links.push(link);
		else groups.push({ date: link.addedAt, links: [link] });
	}
	return groups;
}

/** La fecha local del visitante en `YYYY-MM-DD`. */
export function todayLocal(now = new Date()): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function format(date: string, locale: string, options: Intl.DateTimeFormatOptions): string {
	const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
	return formatter.format(new Date(`${date}T00:00:00Z`)).replace(/\./g, '');
}

/** Día y mes, sin año: "14 dic" / "Dec 14". */
export function formatDay(date: string, locale: string): string {
	return format(date, locale, { day: 'numeric', month: 'short' });
}

/**
 * Las dos puntas de un rango, tan cortas como se pueda: el mes una sola vez si coincide
 * ("11", "14 dic"), sin año si es el mismo y con fecha completa si cambia de año.
 */
export function rangeParts(from: string, to: string, locale: string): [string, string] {
	if (from.slice(0, 4) !== to.slice(0, 4)) {
		const full: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
		return [format(from, locale, full), format(to, locale, full)];
	}
	if (from.slice(0, 7) !== to.slice(0, 7)) return [formatDay(from, locale), formatDay(to, locale)];
	// Mismo mes: el mes va con la punta que lo lleva en cada idioma ("11 y 14 dic", "Dec 11–14").
	const day = (date: string) => format(date, locale, { day: 'numeric' });
	return locale.startsWith('en') ? [formatDay(from, locale), day(to)] : [day(from), formatDay(to, locale)];
}

/** Rango corto de fechas: "11 y 14 dic", "Dec 11–14", "Nov 28 – Dec 3". */
export function formatRange(from: string, to: string, locale: string): string {
	const [start, end] = rangeParts(from, to, locale);
	if (!locale.startsWith('en')) return `${start} y ${end}`;
	return from.slice(0, 7) === to.slice(0, 7) ? `${start}–${end}` : `${start} – ${end}`;
}
