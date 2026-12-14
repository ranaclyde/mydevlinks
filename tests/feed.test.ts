import { describe, expect, it } from 'vitest';
import { rssFeed } from '../src/lib/feed';
import type { Localized } from '../src/lib/translations';

const site = new URL('https://toolshelf.dev');

function item(id: string, addedAt: string, extra: Partial<Localized> & { description?: string; name?: string } = {}): Localized {
	const { description = `Descripción de ${id}`, name = id, ...rest } = extra;
	return {
		link: { id, name, addedAt, category: 'icons', description } as unknown as Localized['link'],
		translated: true,
		descriptionTranslated: true,
		...rest,
	};
}

const itemsOf = (xml: string) => [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)].map((match) => match[0]);

describe('rssFeed', () => {
	it('da un RSS 2.0 con 30 ítems como máximo, del más reciente al más antiguo', () => {
		const items = Array.from({ length: 40 }, (_, i) => item(`l${i}`, `2026-11-${String((i % 28) + 1).padStart(2, '0')}`));
		const xml = rssFeed({ items, locale: 'es', site });
		expect(xml).toContain('<rss version="2.0"');
		const dates = itemsOf(xml).map((entry) => entry.match(/<pubDate>([^<]+)/)![1]);
		expect(dates).toHaveLength(30);
		const times = dates.map((date) => Date.parse(date));
		expect(times).toEqual([...times].sort((a, b) => b - a));
	});

	it('cada ítem lleva título, enlace a la ficha, guid, descripción y fecha RFC 822', () => {
		const xml = rssFeed({ items: [item('uno', '2026-12-14', { name: 'Uno' })], locale: 'es', site });
		const [entry] = itemsOf(xml);
		expect(entry).toContain('<title>Uno · ');
		expect(entry).toContain('<link>https://toolshelf.dev/tool/uno</link>');
		expect(entry).toContain('<guid isPermaLink="true">https://toolshelf.dev/tool/uno</guid>');
		expect(entry).toContain('<description>Descripción de uno</description>');
		expect(entry).toContain(`<pubDate>${new Date('2026-12-14T12:00:00Z').toUTCString()}</pubDate>`);
	});

	it('escapa &, < y > del texto', () => {
		const xml = rssFeed({ items: [item('x', '2026-12-14', { name: 'A & B', description: '<b> y &' })], locale: 'es', site });
		expect(xml).toContain('A &amp; B');
		expect(xml).toContain('&lt;b&gt; y &amp;');
	});

	it('excluye los enlaces sin descripción', () => {
		const xml = rssFeed({ items: [item('v', '2026-12-14'), item('u', '2026-12-13', { description: '' })], locale: 'es', site });
		expect(itemsOf(xml)).toHaveLength(1);
	});

	it('en inglés omite lo sin traducir y enlaza a /en/tool', () => {
		const xml = rssFeed({
			items: [item('si', '2026-12-14'), item('no', '2026-12-13', { descriptionTranslated: false })],
			locale: 'en',
			site,
		});
		const entries = itemsOf(xml);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toContain('https://toolshelf.dev/en/tool/si');
		expect(xml).toContain('<language>en</language>');
		expect(xml).toContain('href="https://toolshelf.dev/en/rss.xml" rel="self"');
	});
});
