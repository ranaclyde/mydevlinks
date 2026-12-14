import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, parse } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { useTranslations } from '../../src/i18n/ui';
import { formatDate } from '../../src/lib/details';
import { matches } from '../../src/lib/filter';
import type { Link } from '../../src/lib/links';
import { ageInDays, latestBatch, sortByRecent } from '../../src/lib/news';

interface RawLink {
	id: string;
	name: string;
	url: string;
	description?: string;
	category: string;
	tech: string[];
	tags?: string[];
	logo?: string;
	status: string;
	verified: boolean;
	private: boolean;
	featured?: boolean;
	addedAt: string;
}

const links: RawLink[] = JSON.parse(readFileSync('src/data/links.json', 'utf8'));
const publicLinks = links.filter((link) => !link.private);
const allTechs = [...new Set(publicLinks.flatMap((link) => link.tech))];
const TOTAL = String(publicLinks.length);

const count = (page: Page) => page.locator('[data-count-value]');
const visibleCards = (page: Page) => page.locator('[data-card]:visible');

async function openFilters(page: Page, isMobile: boolean) {
	if (isMobile) await page.getByRole('button', { name: /^Filtros/ }).click();
}

/**
 * Las casillas están ocultas a la vista; en móvil pueden quedar bajo la barra fija
 * "Ver resultados" sin salir de la pantalla. Se centran antes de marcarlas.
 */
async function pick(option: Locator) {
	await option.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	await option.check({ force: true });
}

const cardOf = (page: Page, link: RawLink) =>
	page.locator(`[data-card][data-name=${JSON.stringify(link.name)}]`);

function filesIn(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? filesIn(path) : [path];
	});
}

test.beforeEach(async ({ page }, testInfo) => {
	if (testInfo.title.includes('sin JavaScript')) return;
	await page.goto('/');
	await expect(count(page)).toHaveText(TOTAL);
});

test('Componentes + React + Tailwind muestra sus enlaces', async ({ page, isMobile }) => {
	const expected = publicLinks.filter((link) =>
		matches(link, { query: '', category: 'components', tech: ['React', 'Tailwind'] }),
	).length;
	expect(expected).toBeGreaterThan(0);

	await openFilters(page, isMobile);
	await pick(page.getByRole('radio', { name: /Componentes y UI kits/ }));
	await pick(page.getByRole('checkbox', { name: /^React\s/ }));
	await pick(page.getByRole('checkbox', { name: /^Tailwind/ }));

	await expect(count(page)).toHaveText(String(expected));
	await expect(visibleCards(page)).toHaveCount(expected);
	await expect(visibleCards(page).first().locator('.chip.hit')).toHaveCount(2);
	await expect(visibleCards(page).first().locator('.chip').nth(0)).toHaveClass(/hit/);
});

test('animacion encuentra los enlaces de Animación', async ({ page }) => {
	await page.getByRole('searchbox', { name: 'Buscar' }).fill('animacion');

	const inCategory = publicLinks.filter((link) => link.category === 'animation');
	const shown = Number(await count(page).textContent());
	expect(shown).toBeGreaterThanOrEqual(inCategory.length);
	await expect(page.locator(`[data-card][data-category="animation"]:visible`)).toHaveCount(
		inCategory.length,
	);
});

test('react en la búsqueda activa el filtro y resalta la tecnología', async ({ page, isMobile }) => {
	await page.getByRole('searchbox', { name: 'Buscar' }).fill('react');

	const state = { query: 'react', category: null, tech: [] };
	const found = publicLinks.filter((link) => matches(link, state, allTechs));
	await expect(count(page)).toHaveText(String(found.length));
	await expect(page.getByRole('button', { name: 'Quitar React' })).toBeVisible();
	await expect(visibleCards(page).first().locator('.chip.hit')).toHaveText('React');
	await expect(visibleCards(page).first().locator('.chip').first()).toHaveText('React');

	// La casilla es más estricta que la búsqueda, así que marcarla sigue siendo una decisión aparte.
	await openFilters(page, isMobile);
	const box = page.getByRole('checkbox', { name: /^React\s/ });
	await expect(box).not.toBeChecked();
	await pick(box);
	const tagged = publicLinks.filter((link) => link.tech.includes('React'));
	await expect(count(page)).toHaveText(String(tagged.length));
});

test('un enlace se encuentra por su URL, con o sin protocolo', async ({ page }) => {
	const link = publicLinks.find((item) => item.url === 'https://squoosh.app/') as RawLink;
	const search = page.getByRole('searchbox', { name: 'Buscar' });

	await search.fill('squoosh.app');
	await expect(cardOf(page, link)).toBeVisible();
	await search.fill('https://squoosh.app/');
	await expect(cardOf(page, link)).toBeVisible();
	await search.fill('https');
	await expect(cardOf(page, link)).toBeHidden();
});

test('un enlace se encuentra por su nombre aunque nombre una tecnología que no tiene', async ({
	page,
}) => {
	const link = publicLinks.find((item) => item.name === 'Tailwind CSS Animated') as RawLink;
	expect(link.tech).not.toContain('CSS');

	await page.getByRole('searchbox', { name: 'Buscar' }).fill('css animated');
	await expect(cardOf(page, link)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Quitar CSS' })).toBeVisible();
});

test('quitar la píldora de una tecnología escrita la borra de la búsqueda', async ({ page }) => {
	const search = page.getByRole('searchbox', { name: 'Buscar' });
	await search.fill('react tabla');
	await page.getByRole('button', { name: 'Quitar React' }).click();
	await expect(search).toHaveValue('tabla');
});

test('los conteos del panel reflejan los demás filtros y las opciones en 0 se deshabilitan', async ({
	page,
	isMobile,
}) => {
	await openFilters(page, isMobile);
	await pick(page.getByRole('radio', { name: /Fuentes y color/ }));

	const zero = page.getByRole('checkbox', { name: /^Angular/ });
	await expect(zero).toBeDisabled();
	await expect(page.locator('label:has(input[value="Angular"]) [data-count]')).toHaveText('0');
});

test('una búsqueda sin resultados ofrece Limpiar filtros y este restaura todos', async ({ page }) => {
	await page.getByRole('searchbox', { name: 'Buscar' }).fill('zzzzkanban');

	await expect(count(page)).toHaveText('0');
	await expect(page.getByText('Ningún enlace coincide con «zzzzkanban».')).toBeVisible();
	await page.getByRole('button', { name: 'Limpiar filtros' }).click();

	await expect(count(page)).toHaveText(TOTAL);
	await expect(visibleCards(page)).toHaveCount(publicLinks.length);
	await expect(page.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('');
});

test('Ver las N muestra todas las tecnologías y permite filtrarlas', async ({ page, isMobile }) => {
	await openFilters(page, isMobile);
	await expect(page.locator('[data-tech-option]:visible')).toHaveCount(12);

	await page.getByRole('button', { name: /^Ver las \d+/ }).click();
	await expect(page.getByRole('searchbox', { name: 'Filtrar la lista' })).toBeFocused();
	const total = new Set(publicLinks.flatMap((link) => link.tech)).size;
	await expect(page.locator('[data-tech-option]:visible')).toHaveCount(total);

	await page.getByRole('searchbox', { name: 'Filtrar la lista' }).fill('post');
	await expect(page.locator('[data-tech-option]:visible')).toHaveText([/PostgreSQL/]);
});

test('ningún logo está roto', async ({ page }) => {
	const failed: string[] = [];
	page.on('response', (response) => {
		if (response.url().includes('/logos/') && !response.ok()) failed.push(response.url());
	});

	// `onerror` quita las imágenes rotas, así que faltar una en la cuenta también es un fallo.
	await page.evaluate(async () => {
		const images = [...document.images];
		for (const image of images) image.loading = 'eager';
		await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
	});

	const expected = publicLinks.filter((link) => link.logo).length;
	await expect(page.locator('[data-card] img')).toHaveCount(expected);
	const broken = await page.evaluate(() =>
		[...document.images].filter((image) => image.naturalWidth === 0).map((image) => image.src),
	);
	expect([...failed, ...broken]).toEqual([]);
});

test('a 390 px no hay desborde y el panel empieza contraído', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'solo móvil');

	const noOverflow = () =>
		page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
	expect(await noOverflow()).toBe(true);

	const toggle = page.getByRole('button', { name: /^Filtros/ });
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(page.getByRole('radio', { name: 'Todas' })).toBeHidden();
	await expect(page.getByRole('button', { name: /^Ver \d+ enlaces?/ })).toBeHidden();

	await toggle.click();
	expect(await noOverflow()).toBe(true);
	const show = page.getByRole('button', { name: `Ver ${TOTAL} enlaces` });
	await expect(show).toBeVisible();
	await show.click();

	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(show).toBeHidden();
	await expect(page.locator('#resultados')).toBeFocused();
});

test('una consulta larga sin espacios no desborda a 390 px', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'solo móvil');

	await page.getByRole('searchbox', { name: 'Buscar' }).fill('x'.repeat(300));
	await expect(count(page)).toHaveText('0');
	await expect(page.locator('[data-empty-text]')).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('los avisos se ven con palabra y estilo en enlaces reales', async ({ page }) => {
	// Los datos pueden no tener antiguos, sin verificar ni caídos: cada sello se comprueba si hay uno.
	const old = publicLinks.find((link) => link.status === 'outdated' && link.verified);
	const unverified = publicLinks.find((link) => link.status === 'active' && !link.verified);
	const lost = publicLinks.filter((link) => link.status === 'down' && !link.verified);
	test.skip(!old && !unverified && !lost.length, 'no hay enlaces con aviso en los datos');

	if (old) await expect(cardOf(page, old).getByText('Antiguo', { exact: true })).toBeVisible();

	if (unverified) {
		const pending = cardOf(page, unverified);
		await expect(pending.getByText('Sin verificar', { exact: true })).toBeVisible();
		await expect(pending.getByText('Todavía sin descripción ni tecnologías.')).toBeVisible();
		await expect(pending.locator('.card')).toHaveCSS('border-top-style', 'dashed');
		await expect(pending.locator('.chip')).toHaveCount(0);
	}

	for (const link of lost) {
		const card = cardOf(page, link);
		await expect(card.getByText('Caído', { exact: true })).toBeVisible();
		await expect(card.getByText('Sin verificar', { exact: true })).toHaveCount(0);
		await expect(card.getByText('Sin descripción: el sitio no responde.')).toBeVisible();
		await expect(card.locator('.card')).toHaveCSS('border-top-style', 'dashed');
		await expect(card.locator('.chip')).toHaveCount(0);
	}
});

test('los destacados van primero, con tinte y estrella', async ({ page }) => {
	const featured = publicLinks.filter((link) => link.featured);
	test.skip(!featured.length, 'no hay destacados en los datos');

	const first = page.locator('[data-card]').first();
	expect(featured.map((link) => link.name)).toContain(await first.getAttribute('data-name'));
	for (const link of featured) {
		const card = cardOf(page, link);
		await expect(card.locator('.card.card-featured .card-star')).toBeVisible();
		await expect(card).toContainText('Destacado.');
	}
});

const linkOf = (name: string) => publicLinks.find((link) => link.name === name) as RawLink;

test('la ficha lleva al detalle y la flecha a la web', async ({ page }) => {
	const card = visibleCards(page).first();
	const link = linkOf((await card.getAttribute('data-name')) as string);

	const detail = card.locator('[data-detail]');
	await expect(detail).toHaveAttribute('href', `/tool/${link.id}`);
	await expect(detail).not.toHaveAttribute('target');
	await expect(detail).toHaveAccessibleName(link.name);

	const external = card.locator('[data-external]');
	await expect(external).toHaveAttribute('href', link.url);
	await expect(external).toHaveAttribute('target', '_blank');
	await expect(external).toHaveAttribute('rel', 'noopener noreferrer');
	await expect(external).toHaveAccessibleName(`Abrir ${link.name} en otra pestaña`);

	// Clic real en la descripción: lo recibe el enlace estirado que cubre la ficha.
	const box = (await card.locator('p').boundingBox())!;
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await expect(page).toHaveURL(`/tool/${link.id}`);
});

test('la flecha es su propio objetivo de clic', async ({ page, isMobile }) => {
	const external = visibleCards(page).first().locator('[data-external]');
	const box = (await external.boundingBox())!;
	const min = isMobile ? 40 : 24;
	expect(box.width).toBeGreaterThanOrEqual(min);
	expect(box.height).toBeGreaterThanOrEqual(min);

	const hit = await page.evaluate(
		({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-external]') !== null,
		{ x: box.x + box.width / 2, y: box.y + box.height / 2 },
	);
	expect(hit).toBe(true);
});

test('con teclado se llega al detalle y después a la flecha', async ({ page, isMobile }) => {
	test.skip(isMobile, 'requiere teclado');

	const card = visibleCards(page).first();
	await page.locator('#resultados').focus();
	// El selector de orden va entre el conteo y las fichas.
	await page.keyboard.press('Tab');
	await expect(page.locator('[data-sort]')).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(card.locator('[data-detail]')).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(card.locator('[data-external]')).toBeFocused();
});

test('no hay enlaces anidados', async ({ page }) => {
	await expect(page.locator('a a')).toHaveCount(0);
});

test('el teclado llega a Saltar a resultados', async ({ page, isMobile }) => {
	test.skip(isMobile, 'requiere teclado');

	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Saltar a resultados' });
	await expect(skip).toBeFocused();
	await expect(skip).toBeInViewport();
	await page.keyboard.press('Enter');
	await expect(page.locator('#resultados')).toBeFocused();
});

test('al quitar un filtro el foco no cae en body', async ({ page, isMobile }) => {
	await openFilters(page, isMobile);
	await pick(page.getByRole('checkbox', { name: /^React\s/ }));
	await pick(page.getByRole('checkbox', { name: /^Tailwind/ }));

	await page.getByRole('button', { name: 'Quitar React' }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Quitar Tailwind' })).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(page.locator('#resultados')).toBeFocused();
	await expect(count(page)).toHaveText(TOTAL);
});

test('una opción en 0 marcada se puede desmarcar', async ({ page, isMobile }) => {
	await openFilters(page, isMobile);
	await pick(page.getByRole('checkbox', { name: /^React\s/ }));
	await page.getByRole('searchbox', { name: 'Buscar' }).fill('xqxqxq');

	await expect(count(page)).toHaveText('0');
	await expect(page.getByRole('checkbox', { name: /^React\s/ })).toBeEnabled();
	await expect(page.getByRole('checkbox', { name: /^Vue/ })).toBeDisabled();
});

/** Abre el selector de tema y elige uno. */
async function chooseTheme(page: Page, name: string) {
	await page.getByLabel(/^Tema: /).click();
	await page.getByRole('button', { name }).click();
}

test('el tema elegido se guarda y el selector lo muestra', async ({ page }) => {
	await chooseTheme(page, 'Oscuro');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('button', { name: 'Oscuro' })).toBeHidden();
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByLabel('Tema: Oscuro')).toBeVisible();
	await page.getByLabel('Tema: Oscuro').click();
	await expect(page.getByRole('button', { name: 'Oscuro' })).toHaveAttribute('aria-pressed', 'true');

	await page.getByRole('button', { name: 'Sistema' }).click();
	await expect(page.locator('html')).not.toHaveAttribute('data-theme');
});

test('un tema guardado no válido vuelve al del sistema', async ({ page }) => {
	await page.evaluate(() => localStorage.setItem('mdl-theme', 'rosa'));
	await page.reload();

	await expect(page.locator('html')).not.toHaveAttribute('data-theme');
	await expect(page.getByLabel('Tema: Sistema')).toBeVisible();
});

test('los selectores del encabezado se cierran con Escape, con un clic afuera y al abrir el otro', async ({ page }) => {
	const theme = page.getByLabel(/^Tema: /);
	const language = page.getByLabel('Idioma: Español');
	const english = page.getByRole('link', { name: 'English' });
	const dark = page.getByRole('button', { name: 'Oscuro' });

	await language.click();
	await expect(english).toBeVisible();
	await theme.click();
	await expect(english).toBeHidden();
	await expect(dark).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(dark).toBeHidden();
	await expect(theme).toBeFocused();

	await language.click();
	await page.locator('main').click({ position: { x: 5, y: 5 } });
	await expect(english).toBeHidden();
});

test.describe('sin JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('sin JavaScript se ven todas las fichas', async ({ page }) => {
		await page.goto('/');
		await expect(visibleCards(page)).toHaveCount(publicLinks.length);
		await expect(page.locator('[data-side]')).toBeHidden();
	});
});

test('ningún enlace privado aparece en el build', () => {
	const files = filesIn('dist');
	expect(files.length).toBeGreaterThan(0);

	for (const link of links.filter((item) => item.private)) {
		const url = new URL(link.url);
		const needles = [link.name, link.url.replace(/\/$/, ''), url.hostname].map((text) =>
			text.toLowerCase(),
		);
		const logoStems = [link.id, ...(link.logo ? [parse(link.logo).name] : [])];

		for (const file of files) {
			expect(logoStems).not.toContain(parse(file).name);
			const path = file.toLowerCase();
			const content = readFileSync(file, 'latin1').toLowerCase();
			for (const needle of needles) {
				expect(path).not.toContain(needle);
				expect(content.includes(needle), `${needle} en ${file}`).toBe(false);
			}
		}
	}
});

test('en táctil la ficha muestra tres tecnologías y el +N en una sola línea', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'solo táctil');

	const link = publicLinks.find((item) => item.tech.length > 5) as RawLink;
	const card = cardOf(page, link);
	await expect(card.locator('[data-more]')).toHaveText(`+${link.tech.length - 3}`);
	await expect(card.locator('[data-chips] > .chip:visible')).toHaveCount(4);
	const row = card.locator('[data-chips]');
	const { scroll, client } = await row.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
	expect(scroll).toBeLessThanOrEqual(client);
});

test('las fichas del directorio miden lo mismo y sus chips no pasan de una línea', async ({ page, isMobile }) => {
	test.skip(isMobile, 'en una columna cada ficha mide lo suyo');

	const sizes = await page.locator('[data-card]:not([hidden]) > .card').evaluateAll((cards) =>
		cards.map((card) => Math.round(card.getBoundingClientRect().height)),
	);
	expect(new Set(sizes).size).toBe(1);
	const overflowing = await page
		.locator('.chip-row')
		.evaluateAll((rows) => rows.filter((row) => row.scrollWidth > row.clientWidth + 1).length);
	expect(overflowing).toBe(0);
});

test('el final del panel se alcanza con la rueda y la página arriba', async ({ page, isMobile }) => {
	test.skip(isMobile, 'solo escritorio');

	const more = page.getByRole('button', { name: /^Ver las \d+/ });
	await expect(more).not.toBeInViewport({ ratio: 1 });

	await page.mouse.move(130, 400);
	await page.mouse.wheel(0, 5000);

	await expect(more).toBeInViewport({ ratio: 1 });
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('el tipo de galería filtra dentro de Galerías y se pierde al cambiar de categoría', async ({
	page,
	isMobile,
}) => {
	const GALLERY = 'inspiration';
	const galleries = publicLinks.filter((link) => link.category === GALLERY);
	const sections = galleries.filter((link) => link.tags?.includes('sections'));
	expect(sections.length).toBeGreaterThan(0);

	await openFilters(page, isMobile);
	await expect(page.getByRole('group', { name: 'Tipo de galería' })).toBeHidden();

	await pick(page.getByRole('radio', { name: /Galerías de inspiración/ }));
	await expect(page.getByRole('group', { name: 'Tipo de galería' })).toBeVisible();
	await pick(page.getByRole('radio', { name: /^Secciones/ }));

	await expect(count(page)).toHaveText(String(sections.length));
	await expect(page.getByRole('button', { name: 'Quitar tipo Secciones' })).toBeVisible();
	await expect(visibleCards(page).first().locator('[data-tag="sections"]')).toBeVisible();

	await pick(page.getByRole('radio', { name: /Componentes y UI kits/ }));
	await expect(page.getByRole('group', { name: 'Tipo de galería' })).toBeHidden();
	await expect(page.getByRole('button', { name: /^Quitar tipo/ })).toHaveCount(0);
});

test('los filtros se guardan en la URL y sobreviven a recargar', async ({ page, isMobile }) => {
	await openFilters(page, isMobile);
	await pick(page.getByRole('radio', { name: /Componentes y UI kits/ }));
	await pick(page.getByRole('checkbox', { name: /^React\s/ }));

	const expected = publicLinks.filter((link) =>
		matches(link, { query: '', category: 'components', tech: ['React'] }),
	).length;
	await expect(count(page)).toHaveText(String(expected));
	await expect.poll(() => page.url()).toContain('category=');
	expect(page.url()).toContain('tech=React');

	await page.reload();
	await expect(count(page)).toHaveText(String(expected));
	await expect(page.getByRole('button', { name: 'Quitar React' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Quitar categoría Componentes y UI kits' })).toBeVisible();
	await openFilters(page, isMobile);
	await expect(page.getByRole('checkbox', { name: /^React\s/ })).toBeChecked();
	await expect(page.getByRole('radio', { name: /Componentes y UI kits/ })).toBeChecked();
});

test('parámetros inválidos en la URL no rompen el directorio', async ({ page }) => {
	await page.goto('/?category=nada&tech=Foo');
	await expect(count(page)).toHaveText(TOTAL);
	await expect.poll(() => new URL(page.url()).search).toBe('');
});

test('el filtro de precio suma opciones, va a la URL y la tarjeta muestra su precio', async ({
	page,
	isMobile,
}) => {
	const pricingOf = (id: string) =>
		(JSON.parse(readFileSync(`src/data/details/${id}.json`, 'utf8')) as { pricing: string }).pricing;
	const priced = publicLinks.map((link) => ({ link, pricing: pricingOf(link.id) }));
	const free = priced.filter((item) => item.pricing === 'free');
	const freeOrFreemium = priced.filter((item) => item.pricing !== 'paid');

	await openFilters(page, isMobile);
	await pick(page.getByRole('checkbox', { name: /^Gratis/ }));
	await expect(count(page)).toHaveText(String(free.length));
	await expect(page).toHaveURL(/[?&]price=free/);
	await expect(page.getByRole('button', { name: 'Quitar precio Gratis' })).toBeVisible();
	const card = cardOf(page, free[0].link);
	await expect(card.locator('[data-price]')).toHaveText(/Gratis/);
	await expect(card.locator('[data-price]')).toHaveAttribute('data-price', 'free');

	await pick(page.getByRole('checkbox', { name: /^Freemium/ }));
	await expect(count(page)).toHaveText(String(freeOrFreemium.length));

	await page.reload();
	await expect(count(page)).toHaveText(String(freeOrFreemium.length));
	await page.getByRole('button', { name: 'Quitar precio Gratis' }).click();
	await page.getByRole('button', { name: 'Quitar precio Freemium' }).click();
	await expect(count(page)).toHaveText(TOTAL);
});

test.describe('novedades', () => {
	/** Fecha fija para que "Últimos 7 días" no dependa del día en que corren las pruebas. */
	const TODAY = '2026-12-14';
	const fixClock = async (page: Page) => {
		await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00`));
	};

	test('?sort=recent pone primero el enlace más reciente, bajo el título de su mes', async ({ page }) => {
		const relevant = await visibleCards(page).first().getAttribute('data-name');
		await fixClock(page);
		await page.goto('/?sort=recent');
		await expect(count(page)).toHaveText(TOTAL);
		const newest = sortByRecent(publicLinks)[0];

		const first = page.locator('[data-grid] > li:visible').first();
		await expect(first).toHaveAttribute('data-month', newest.addedAt.slice(0, 7));
		// El título del mes sale de la fecha del enlace más reciente, como lo arma el navegador.
		const month = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
			new Date(`${newest.addedAt}T00:00:00Z`),
		);
		await expect(first.locator('h3')).toHaveText(month.charAt(0).toLocaleUpperCase('es') + month.slice(1));
		await expect(visibleCards(page).first()).toHaveAttribute('data-name', newest.name);
		await expect(page.locator('[data-sort]')).toHaveValue('recent');

		// Volver a relevancia quita los títulos y repone el orden original.
		await page.locator('[data-sort]').selectOption('relevance');
		await expect(page.locator('[data-month]')).toHaveCount(0);
		await expect(visibleCards(page).first()).toHaveAttribute('data-name', relevant ?? '');
		await expect.poll(() => new URL(page.url()).search).toBe('');
	});

	test('"Últimos 7 días" deja solo los agregados esa semana y va a la URL', async ({ page, isMobile }) => {
		await fixClock(page);
		await page.goto('/');
		await expect(count(page)).toHaveText(TOTAL);
		const recent = publicLinks.filter((link) => ageInDays(link.addedAt, TODAY) < 7);
		expect(recent.length).toBeGreaterThan(0);

		await openFilters(page, isMobile);
		await pick(page.getByRole('radio', { name: /^Últimos 7 días/ }));
		await expect(count(page)).toHaveText(String(recent.length));
		await expect(page).toHaveURL(/[?&]added=week/);
		const shown = await visibleCards(page).evaluateAll((els) =>
			els.map((el) => (el as HTMLElement).dataset.added ?? ''),
		);
		expect(shown).toHaveLength(recent.length);
		for (const date of shown) expect(ageInDays(date, TODAY)).toBeLessThan(7);

		await page.getByRole('button', { name: 'Quitar agregados: Últimos 7 días' }).click();
		await expect(count(page)).toHaveText(TOTAL);
		await expect.poll(() => new URL(page.url()).search).toBe('');
	});

	test('el sello "Nuevo" aparece en las fichas recientes y se oculta pasados 14 días', async ({ page }) => {
		await fixClock(page);
		await page.goto('/');
		const stamp = page.locator('[data-card][data-name="beUI"] [data-new-stamp]');
		await expect(stamp).toBeVisible();
		await expect(stamp).toContainText('Nuevo');
		await expect(stamp).toHaveAttribute('title', 'Agregado el 14 dic 2026');
		// Lucide se agregó el 3 dic: con el reloj en el 14 dic sigue dentro de los 14 días, sin importar la fecha del build.
		await expect(page.locator('[data-card][data-name="Lucide"] [data-new-stamp]')).toBeVisible();

		// 27 días después ninguna ficha conserva el sello, aunque el build lo haya pintado.
		await page.clock.setFixedTime(new Date('2027-01-10T12:00:00'));
		await page.goto('/');
		await expect(count(page)).toHaveText(TOTAL);
		await expect(page.locator('[data-new-stamp]:visible')).toHaveCount(0);
	});
});

test.describe('franja de novedades', () => {
	const NEWS_KEY = 'toolshelf:news';
	const news = (page: Page) => page.locator('[data-news]');
	const monthLink = (page: Page) => news(page).locator('[data-news-month]');
	// Todo lo esperado sale de los datos, para que agregar enlaces no rompa estas pruebas.
	const batch = latestBatch(publicLinks as unknown as Link[]);
	const batchLinks = batch.flatMap((group) => group.links);
	const latest = batch[0]?.date ?? '';
	const oldest = batch[batch.length - 1]?.date ?? '';
	const SHOWN_NAMES = 3;

	/** "6 agregados entre el 11 y el 14 dic", como el resumen de la franja. */
	function summaryOf(locale: 'es' | 'en') {
		const t = useTranslations(locale);
		return latest === oldest
			? t.newsSummaryOn(batchLinks.length, latest)
			: t.newsSummary(batchLinks.length, oldest, latest);
	}

	/** "Lunes · 14 dic 2026", como el título de cada grupo. */
	function groupLabel(date: string, locale: 'es' | 'en') {
		const day = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(date));
		return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${formatDate(date, locale)}`;
	}

	const names = useTranslations('es').newsMore(
		batchLinks.slice(0, SHOWN_NAMES).map((link) => link.name),
		Math.max(0, batchLinks.length - SHOWN_NAMES),
	);

	/** `date` más `days` días, en `YYYY-MM-DD`. */
	function addDays(date: string, days: number) {
		const next = new Date(`${date}T00:00:00Z`);
		next.setUTCDate(next.getUTCDate() + days);
		return next.toISOString().slice(0, 10);
	}

	test('en escritorio, sin nada guardado, arranca abierta con los enlaces recientes por fecha', async ({
		page,
		isMobile,
	}) => {
		test.skip(isMobile, 'solo escritorio');
		expect(batchLinks.length).toBeGreaterThan(0);

		await expect(news(page)).toHaveAttribute('open', '');
		await expect(news(page)).toHaveAttribute('data-latest', latest);
		await expect(news(page).getByRole('heading', { name: 'Novedades' })).toBeVisible();
		await expect(news(page).locator('summary')).toContainText('Minimizar');
		await expect(news(page).locator('summary')).toContainText(summaryOf('es'));
		const groups = news(page).locator('[data-news-group]');
		await expect(groups).toHaveCount(batch.length);
		for (const [index, group] of batch.entries()) {
			await expect(groups.nth(index)).toContainText(groupLabel(group.date, 'es'));
		}
		const items = news(page).locator('[data-news-item]');
		await expect(items).toHaveCount(batchLinks.length);
		await expect(items).toHaveText(batchLinks.map((link) => new RegExp(link.name)));
		await expect(items.first()).toHaveAttribute('href', `/tool/${batchLinks[0].id}`);
		// El enlace lleva a los del último mes, los más nuevos primero.
		await expect(news(page).getByRole('link', { name: /^Ver los \d+ de los últimos 30 días/ })).toHaveAttribute(
			'href',
			'/?added=month&sort=recent#resultados',
		);

		await page.goto('/en');
		await expect(news(page).getByRole('heading', { name: "What's new" })).toBeVisible();
		await expect(news(page).locator('[data-news-group]').first()).toContainText(groupLabel(latest, 'en'));
		await expect(news(page).locator('summary')).toContainText(summaryOf('en'));
		await expect(monthLink(page)).toHaveAttribute('href', '/en?added=month&sort=recent#resultados');
	});

	test('el conteo de "Ver los N" se recalcula con la fecha del visitante', async ({ page, isMobile }) => {
		const summary = news(page).locator('summary');
		// Con el reloj en la fecha más reciente, cuenta los agregados en los 30 días anteriores.
		await page.clock.setFixedTime(new Date(`${latest}T12:00:00`));
		await page.goto('/');
		await expect(count(page)).toHaveText(TOTAL);
		if (isMobile) await summary.click();
		const month = publicLinks.filter((link) => ageInDays(link.addedAt, latest) < 30).length;
		await expect(monthLink(page)).toBeVisible();
		await expect(monthLink(page)).toHaveText(`${useTranslations('es').newsSeeMonth(month)} →`);

		// 30 días después del último alta no queda ninguno: el enlace se oculta en vez de prometer 0.
		await page.clock.setFixedTime(new Date(`${addDays(latest, 30)}T12:00:00`));
		await page.goto('/');
		await expect(count(page)).toHaveText(TOTAL);
		if ((await news(page).getAttribute('open')) === null) await summary.click();
		await expect(news(page)).toHaveAttribute('open', '');
		await expect(monthLink(page)).toBeHidden();
	});

	test('minimizada sigue cerrada al recargar y resume los nombres', async ({ page }) => {
		const summary = news(page).locator('summary');
		// En móvil arranca cerrada: se abre primero para minimizarla como en escritorio.
		if ((await news(page).getAttribute('open')) === null) await summary.click();
		await expect(news(page)).toHaveAttribute('open', '');
		await summary.click();
		await expect(news(page)).not.toHaveAttribute('open');
		await expect
			.poll(() => page.evaluate((key) => localStorage.getItem(key), NEWS_KEY))
			.toBe(JSON.stringify({ collapsed: true, latest }));

		await page.reload();
		await expect(count(page)).toHaveText(TOTAL);
		await expect(news(page)).not.toHaveAttribute('open');
		await expect(summary).toContainText('Mostrar');
		await expect(summary).toContainText(names);
	});

	test('si llegaron enlaces más nuevos que los guardados, arranca abierta y olvida la elección', async ({
		page,
	}) => {
		await page.addInitScript(
			({ key, before }) => {
				if (!sessionStorage.getItem('sembrado')) {
					localStorage.setItem(key, JSON.stringify({ collapsed: true, latest: before }));
					sessionStorage.setItem('sembrado', '1');
				}
			},
			{ key: NEWS_KEY, before: addDays(latest, -1) },
		);
		await page.goto('/');
		await expect(news(page)).toHaveAttribute('open', '');
		expect(await page.evaluate((key) => localStorage.getItem(key), NEWS_KEY)).toBeNull();
	});

	test('a 390 px, sin nada guardado, arranca cerrada', async ({ page, isMobile }) => {
		test.skip(!isMobile, 'solo móvil');
		await expect(news(page)).not.toHaveAttribute('open');
		await expect(news(page).locator('summary')).toContainText('Mostrar');
		await expect(news(page).locator('summary')).toContainText(names);
		expect(await page.evaluate((key) => localStorage.getItem(key), NEWS_KEY)).toBeNull();
	});

	test('con localStorage bloqueado usa el estado por defecto y no hay errores en la consola', async ({
		page,
		isMobile,
	}) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		page.on('console', (message) => {
			if (message.type() === 'error') errors.push(message.text());
		});
		await page.addInitScript(() => {
			Object.defineProperty(window, 'localStorage', {
				get() {
					throw new Error('bloqueado');
				},
			});
		});
		await page.goto('/');
		await expect(count(page)).toHaveText(TOTAL);
		// Igual que sin nada guardado: abierta en escritorio y cerrada a 390 px.
		if (isMobile) {
			await expect(news(page)).not.toHaveAttribute('open');
			await news(page).locator('summary').click();
			await expect(news(page)).toHaveAttribute('open', '');
		} else {
			await expect(news(page)).toHaveAttribute('open', '');
			// Plegarla tampoco debe fallar.
			await news(page).locator('summary').click();
			await expect(news(page)).not.toHaveAttribute('open');
		}
		expect(errors).toEqual([]);
	});
});
