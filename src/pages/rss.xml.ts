import type { APIRoute } from 'astro';
import { rssFeed } from '../lib/feed';
import { loadCatalog } from '../lib/catalog';

export const GET: APIRoute = async ({ site }) => {
	const items = await loadCatalog('es', false);
	return new Response(rssFeed({ items, locale: 'es', site }), {
		headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
	});
};
