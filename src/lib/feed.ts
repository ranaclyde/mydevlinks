import { localizePath, useTranslations, type Locale } from '../i18n/ui';
import { absoluteUrl, escapeXml, linkPath, SITE_NAME } from './seo';
import { sortByRecent } from './news';
import type { Localized } from './translations';

/** Cuántas novedades lleva el feed. */
export const FEED_LIMIT = 30;

/** Ruta pública del feed de un idioma. */
export function feedPath(locale: Locale): string {
	return localizePath('/rss.xml', locale);
}

/** Título del canal; el layout lo reusa para anunciar el feed. */
export function feedTitle(locale: Locale): string {
	return `${SITE_NAME} · ${useTranslations(locale).newsFeedTitle}`;
}

/**
 * Feed RSS 2.0 con los enlaces más recientes. Deja fuera los que no tienen descripción
 * (sin verificar) y, en inglés, los que no la tienen traducida.
 */
export function rssFeed({
	items,
	locale,
	site,
	limit = FEED_LIMIT,
}: {
	items: Localized[];
	locale: Locale;
	site: URL | undefined;
	limit?: number;
}): string {
	const t = useTranslations(locale);
	const url = (path: string) => escapeXml(absoluteUrl(path, site));
	const recent = sortByRecent(
		items
			.filter((item) => item.link.description?.trim() && item.descriptionTranslated)
			.map((item) => ({ ...item, name: item.link.name, addedAt: item.link.addedAt })),
	).slice(0, limit);
	const date = (addedAt: string) => new Date(`${addedAt}T12:00:00Z`).toUTCString();

	const entries = recent
		.map(({ link }) => {
			const page = url(localizePath(linkPath(link.id), locale));
			const category = (t.categories as Record<string, string>)[link.category] ?? link.category;
			return [
				'\t\t<item>',
				`\t\t\t<title>${escapeXml(`${link.name} · ${category}`)}</title>`,
				`\t\t\t<link>${page}</link>`,
				`\t\t\t<guid isPermaLink="true">${page}</guid>`,
				`\t\t\t<description>${escapeXml(link.description ?? '')}</description>`,
				`\t\t\t<pubDate>${date(link.addedAt)}</pubDate>`,
				'\t\t</item>',
			].join('\n');
		})
		.join('\n');

	const channel = [
		`\t\t<title>${escapeXml(feedTitle(locale))}</title>`,
		`\t\t<link>${url(localizePath('/', locale))}</link>`,
		`\t\t<description>${escapeXml(t.siteDescription)}</description>`,
		`\t\t<language>${locale}</language>`,
		`\t\t<atom:link href="${url(feedPath(locale))}" rel="self" type="application/rss+xml"/>`,
		...(recent[0] ? [`\t\t<lastBuildDate>${date(recent[0].link.addedAt)}</lastBuildDate>`] : []),
	].join('\n');

	return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n\t<channel>\n${channel}\n${entries}\n\t</channel>\n</rss>\n`;
}
