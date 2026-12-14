import { describe, expect, it } from 'vitest';
import type { Link } from '../src/lib/links';
import { ageInDays, isNew, latestBatch, sortByRecent, todayLocal } from '../src/lib/news';

function link(name: string, addedAt: string): Link {
	return { name, addedAt } as Link;
}

describe('antigüedad', () => {
	it('cuenta los días enteros entre dos fechas', () => {
		expect(ageInDays('2026-12-01', '2026-12-14')).toBe(13);
	});

	it('marca como nuevo lo agregado hace menos de 14 días', () => {
		expect(isNew('2026-12-01', '2026-12-14')).toBe(true);
		expect(isNew('2026-11-30', '2026-12-14')).toBe(false);
	});
});

describe('latestBatch', () => {
	it('agrupa por fecha los enlaces de los 7 días previos al más reciente', () => {
		const links = [
			link('a', '2026-12-14'),
			link('b', '2026-12-14'),
			link('c', '2026-12-11'),
			link('d', '2026-12-11'),
			link('e', '2026-12-07'),
			link('f', '2026-12-03'),
		];
		const batch = latestBatch(links);
		expect(batch.map((group) => group.date)).toEqual(['2026-12-14', '2026-12-11', '2026-12-07']);
		expect(batch.flatMap((group) => group.links.map((l) => l.name))).not.toContain('f');
	});

	it('corta en 9 y ordena por nombre dentro de un mismo día', () => {
		const names = 'lkjihgfedcba'.split('');
		const batch = latestBatch(names.map((name) => link(name, '2026-12-14')));
		expect(batch).toHaveLength(1);
		expect(batch[0].links.map((l) => l.name)).toEqual('abcdefghi'.split(''));
	});

	it('devuelve vacío sin enlaces', () => {
		expect(latestBatch([])).toEqual([]);
	});
});

describe('sortByRecent', () => {
	it('ordena por fecha descendente y por nombre a igual fecha', () => {
		const sorted = sortByRecent([
			{ name: 'b', addedAt: '2026-12-11' },
			{ name: 'a', addedAt: '2026-12-11' },
			{ name: 'c', addedAt: '2026-12-14' },
		]);
		expect(sorted.map((item) => item.name)).toEqual(['c', 'a', 'b']);
	});
});

describe('todayLocal', () => {
	it('usa la fecha local y no la UTC', () => {
		expect(todayLocal(new Date(2026, 11, 14, 23, 30))).toBe('2026-12-14');
	});
});
