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
