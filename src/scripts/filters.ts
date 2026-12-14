import {
	activeTechs,
	addedCounts,
	categoryCounts,
	facetCounts,
	matches,
	normalize,
	pricingCounts,
	queryWithoutTech,
	queryWithoutWords,
	splitQuery,
	tagCounts,
	TOP_TECHS,
	VISIBLE_TECH,
	SORT_MODES,
	type FilterItem,
	type FilterState,
	type SortMode,
} from '../lib/filter';
import { labelOf, useTranslations } from '../i18n/ui';
import { PRICING } from '../lib/details';
import { GALLERY } from '../lib/links';
import { ADDED_DAYS, ADDED_RANGES, ageInDays, sortByRecent, todayLocal, type AddedRange } from '../lib/news';
import { stateFromSearch, stateToSearch } from '../lib/url-state';

const t = useTranslations(document.documentElement.lang);

const ANNOUNCE_DELAY = 700;

interface Card extends FilterItem {
	el: HTMLElement;
	addedAt?: string;
	chips: HTMLElement[];
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T;

const grid = $<HTMLElement>('[data-grid]');
const side = $<HTMLElement>('[data-side]');
const search = $<HTMLInputElement>('[data-search]');
const heading = $<HTMLElement>('#resultados');
const countValue = $<HTMLElement>('[data-count-value]');
const countLabel = $<HTMLElement>('[data-count-label]');
const live = $<HTMLElement>('[data-live]');
const actives = $<HTMLElement>('[data-actives]');
const empty = $<HTMLElement>('[data-empty]');
const emptyText = $<HTMLElement>('[data-empty-text]');
const badge = $<HTMLElement>('[data-badge]');
const toggle = $<HTMLButtonElement>('[data-toggle]');
const showResults = $<HTMLButtonElement>('[data-show-results]');
const categoryCurrent = $<HTMLElement>('[data-category-current]');
const techField = $<HTMLElement>('[data-tech-field]');
const techFilter = $<HTMLInputElement>('[data-tech-filter]');
const techMore = document.querySelector<HTMLButtonElement>('[data-tech-more]');
const techNone = $<HTMLElement>('[data-tech-none]');

const categoryInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="category"]')];
const tagGroup = document.querySelector<HTMLElement>('[data-tags]');
const tagInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="type"]')];
const addedInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="added"]')];
const sortSelect = $<HTMLSelectElement>('[data-sort]');
const priceInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="price"]')];
const techOptions = [...document.querySelectorAll<HTMLElement>('[data-tech-option]')];
const techInputs = techOptions.map((option) => option.querySelector('input') as HTMLInputElement);
const allTechs = techInputs.map((input) => input.value);

const today = todayLocal();
const cards: Card[] = [...document.querySelectorAll<HTMLElement>('[data-card]')].map((el) => ({
	el,
	addedAt: el.dataset.added,
	ageDays: el.dataset.added ? ageInDays(el.dataset.added, today) : undefined,
	name: el.dataset.name ?? '',
	description: el.dataset.description,
	url: el.dataset.url,
	category: el.dataset.category ?? '',
	tech: JSON.parse(el.dataset.tech ?? '[]'),
	tags: JSON.parse(el.dataset.tags ?? '[]'),
	labels: JSON.parse(el.dataset.labels ?? '[]'),
	pricing: el.dataset.pricing,
	chips: [...el.querySelectorAll<HTMLElement>('[data-chip]')],
}));

// "Ver los N de los últimos 30 días" de la franja: el build lo cuenta con su fecha; aquí con la del visitante.
const monthLink = document.querySelector<HTMLElement>('[data-news-month]');
if (monthLink) {
	const monthCount = cards.filter((card) => card.ageDays !== undefined && card.ageDays < ADDED_DAYS.month).length;
	(monthLink.querySelector('[data-news-month-label]') as HTMLElement).textContent = t.newsSeeMonth(monthCount);
	// Sin enlaces del último mes no se promete una lista vacía.
	monthLink.hidden = monthCount === 0;
}

const state: FilterState = stateFromSearch(location.search, {
	categories: categoryInputs.map((input) => input.value).filter(Boolean),
	techs: allTechs,
	tags: tagInputs.map((input) => input.value).filter(Boolean),
	pricing: priceInputs.map((input) => input.value),
});
state.pricing ??= [];
state.added ??= null;
state.sort ??= 'relevance';
let techListOpen = state.tech.some((tech) => allTechs.indexOf(tech) >= TOP_TECHS);
let chipsKey = '';
let announceTimer: ReturnType<typeof setTimeout> | undefined;

function setCount(input: HTMLInputElement, count: number) {
	const label = input.closest('label') as HTMLElement;
	(label.querySelector('[data-count]') as HTMLElement).textContent = String(count);
	// Una opción marcada o con el foco nunca se deshabilita: se perdería la forma de quitarla.
	input.disabled = count === 0 && !input.checked && input !== document.activeElement;
}

function arrangeChips(card: Card, active: Set<string>) {
	if (card.chips.length === 0) return;
	const hits = card.chips.filter((chip) => active.has(chip.dataset.chip ?? ''));
	const others = card.chips.filter((chip) => !hits.includes(chip));
	// Siempre las mismas: la fila es de una línea. Las marcadas van primero.
	const shown = VISIBLE_TECH;
	const ordered = [...hits, ...others];
	const box = card.el.querySelector('[data-chips]') as HTMLElement;
	const more = box.querySelector<HTMLElement>('[data-more]');
	const rest = box.querySelector<HTMLElement>('[data-rest]');

	for (const chip of card.chips) chip.classList.toggle('hit', hits.includes(chip));
	box.prepend(...ordered.slice(0, shown));
	rest?.append(...ordered.slice(shown));
	if (more && rest) {
		const hidden = ordered.length - shown;
		more.textContent = `+${hidden}`;
		more.hidden = hidden === 0;
		rest.hidden = hidden === 0;
	}
}


function addedLabel(range: AddedRange): string {
	return range === 'week' ? t.addedWeek : t.addedMonth;
}

/** Precios marcados en el orden del panel, no en el que se marcaron. */
function selectedPrices(): string[] {
	return PRICING.filter((price) => state.pricing?.includes(price));
}

function listOr(items: string[]): string {
	return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${t.or} ${items.at(-1)}`;
}

function listJoin(items: string[]): string {
	return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${t.and} ${items.at(-1)}`;
}

function pill(text: string, label: string, remove: () => void): HTMLButtonElement {
	const button = document.createElement('button');
	button.type = 'button';
	button.className =
		'border-accent text-accent bg-accent-soft hover:bg-accent hover:text-accent-ink inline-flex min-h-[30px] max-w-full cursor-pointer items-center gap-1.5 border py-[3px] pr-1.5 pl-2.5 text-[13px]';
	button.setAttribute('aria-label', label);
	button.dataset.pill = '';

	const name = document.createElement('span');
	name.className = 'truncate';
	name.textContent = text;
	button.append(name);
	button.insertAdjacentHTML(
		'beforeend',
		'<svg class="flex-none" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6"/></svg>',
	);
	button.addEventListener('click', () => {
		const index = [...actives.querySelectorAll('[data-pill]')].indexOf(button);
		remove();
		render();
		focusAfterRemoving(index);
	});
	return button;
}

function focusAfterRemoving(index: number) {
	const pills = actives.querySelectorAll<HTMLElement>('[data-pill]');
	const clear = (empty.hidden ? actives : empty).querySelector<HTMLElement>('[data-clear]');
	(pills[index] ?? clear ?? heading).focus();
}

function renderActives(words: string[], techs: string[], visible: number) {
	const items: HTMLElement[] = [];
	if (words.length > 0) {
		const text = words.join(' ');
		items.push(
			pill(`«${text}»`, t.removeSearch(text), () => {
				state.query = queryWithoutWords(state.query, allTechs);
				search.value = state.query;
			}),
		);
	}
	if (state.category) {
		const label = labelOf(t, state.category);
		items.push(
			pill(label, t.removeCategory(label), () => {
				state.category = null;
				state.tag = null;
			}),
		);
	}
	if (state.tag) {
		const label = labelOf(t, state.tag);
		items.push(
			pill(label, t.removeType(label), () => {
				state.tag = null;
			}),
		);
	}
	if (state.added) {
		const label = addedLabel(state.added);
		items.push(
			pill(label, t.removeAdded(label), () => {
				state.added = null;
			}),
		);
	}
	for (const price of selectedPrices()) {
		const label = labelOf(t, price);
		items.push(
			pill(label, t.removePrice(label), () => {
				state.pricing = (state.pricing ?? []).filter((item) => item !== price);
			}),
		);
	}
	for (const tech of techs) {
		items.push(pill(tech, t.removeTech(tech), () => removeTech(tech)));
	}
	if (items.length > 0 && visible > 0) {
		const clear = document.createElement('button');
		clear.type = 'button';
		clear.className =
			'text-ink hover:text-accent min-h-[30px] cursor-pointer py-1 pr-1.5 text-[13px] underline underline-offset-3';
		clear.textContent = t.clearFilters;
		clear.dataset.clear = '';
		items.push(clear);
	}
	actives.replaceChildren(...items);
}

function removeTech(tech: string) {
	state.tech = state.tech.filter((item) => item !== tech);
	state.query = queryWithoutTech(state.query, tech, allTechs);
	search.value = state.query;
}

function renderTechList() {
	const query = normalize(techFilter.value.trim());
	let shown = 0;
	techOptions.forEach((option, index) => {
		const inList = techListOpen ? normalize(allTechs[index]).includes(query) : index < TOP_TECHS;
		const checked = state.tech.includes(allTechs[index]);
		// La opción con el foco se queda: al ocultarla el foco caería en body.
		const focused = techInputs[index] === document.activeElement;
		const visible = inList || focused || checked;
		option.hidden = !visible;
		if (visible) shown++;
	});
	techField.hidden = !techListOpen;
	techNone.hidden = shown > 0;
	if (techMore) {
		techMore.setAttribute('aria-expanded', String(techListOpen));
		techMore.textContent = techListOpen ? t.seeLess : t.techMore(allTechs.length);
	}
}

function renderEmpty(words: string[], techs: string[]) {
	const parts = [t.emptyIntro];
	if (words.length > 0) parts.push(t.emptyWith(words.join(' ')));
	if (state.category) parts.push(t.emptyIn(labelOf(t, state.category)));
	if (state.tag) parts.push(t.emptyOfType(labelOf(t, state.tag)));
	const prices = selectedPrices().map((price) => labelOf(t, price).toLowerCase());
	if (prices.length > 0) parts.push(listOr(prices));
	if (techs.length > 0) parts.push(t.emptyTechs(listJoin(techs)));
	if (state.added) parts.push(t.emptyAdded[state.added]);
	emptyText.textContent = `${parts.join(' ')}.`;
}

function announce(count: number) {
	clearTimeout(announceTimer);
	announceTimer = setTimeout(() => {
		live.textContent = `${count} ${t.links(count)}`;
	}, ANNOUNCE_DELAY);
}

const monthFormat = new Intl.DateTimeFormat(t.dateLocale, {
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC',
});

function monthHeading(addedAt: string): HTMLLIElement {
	const text = monthFormat.format(new Date(`${addedAt}T00:00:00Z`));
	const item = document.createElement('li');
	item.className = 'col-span-full pt-2 first:pt-0';
	item.dataset.month = addedAt.slice(0, 7);
	const title = document.createElement('h3');
	title.className = 'text-muted font-mono text-[11px] font-semibold tracking-[.08em] uppercase';
	title.textContent = text.charAt(0).toLocaleUpperCase(t.dateLocale) + text.slice(1);
	item.append(title);
	return item;
}

/**
 * Reordena las fichas en el DOM con `append`: relevancia es el orden del HTML, guardado en `cards`.
 * En "Más recientes" pone un título antes del primer enlace de cada mes.
 */
function applySort() {
	for (const heading of grid.querySelectorAll('[data-month]')) heading.remove();
	if (state.sort === 'name') {
		const sorted = [...cards].sort((a, b) => a.name.localeCompare(b.name, t.dateLocale));
		grid.append(...sorted.map((card) => card.el));
	} else if (state.sort === 'recent') {
		let month = '';
		for (const card of sortByRecent(cards)) {
			const current = card.addedAt?.slice(0, 7) ?? '';
			if (card.addedAt && current !== month) {
				month = current;
				grid.append(monthHeading(card.addedAt));
			}
			grid.append(card.el);
		}
	} else {
		grid.append(...cards.map((card) => card.el));
	}
}

/** Un título de mes se oculta si ninguna ficha de su mes quedó visible. */
function renderMonths() {
	let heading: HTMLElement | null = null;
	let shown = false;
	for (const el of grid.children as HTMLCollectionOf<HTMLElement>) {
		if ('month' in el.dataset) {
			if (heading) heading.hidden = !shown;
			heading = el;
			shown = false;
		} else if (!el.hidden) {
			shown = true;
		}
	}
	if (heading) heading.hidden = !shown;
}

function render() {
	const techs = activeTechs(state, allTechs);
	const active = new Set(techs);
	const { words } = splitQuery(state.query, allTechs);

	let visible = 0;
	for (const card of cards) {
		const show = matches(card, state, allTechs);
		card.el.hidden = !show;
		if (show) visible++;
	}

	renderMonths();

	const key = techs.join('|');
	if (key !== chipsKey) {
		chipsKey = key;
		for (const card of cards) arrangeChips(card, active);
	}

	countValue.textContent = String(visible);
	countLabel.textContent = t.links(visible);
	showResults.textContent = t.showResults(visible);
	announce(visible);

	grid.hidden = visible === 0;
	empty.hidden = visible > 0;
	if (visible === 0) renderEmpty(words, techs);

	const tech = facetCounts(cards, state, allTechs);
	techInputs.forEach((input) => {
		// Una tecnología escrita no marca la casilla: la casilla es más estricta que la búsqueda.
		input.checked = state.tech.includes(input.value);
		setCount(input, tech[input.value] ?? 0);
	});

	const pricing = pricingCounts(cards, state, allTechs);
	for (const input of priceInputs) {
		input.checked = (state.pricing ?? []).includes(input.value);
		setCount(input, pricing[input.value] ?? 0);
	}

	const added = addedCounts(cards, state, allTechs);
	const anyAge = cards.filter((card) => matches(card, { ...state, added: null }, allTechs)).length;
	for (const input of addedInputs) {
		input.checked = input.value === (state.added ?? '');
		setCount(input, input.value ? (added[input.value as AddedRange] ?? 0) : anyAge);
	}

	const category = categoryCounts(cards, state, allTechs);
	const total = Object.values(category).reduce((sum, count) => sum + count, 0);
	for (const input of categoryInputs) {
		input.checked = input.value === (state.category ?? '');
		setCount(input, input.value ? (category[input.value] ?? 0) : total);
	}
	categoryCurrent.textContent = state.category ? labelOf(t, state.category) : '';

	if (tagGroup) {
		tagGroup.hidden = state.category !== GALLERY;
		const tags = tagCounts(cards, state, allTechs);
		const inGallery = categoryCounts(cards, state, allTechs)[GALLERY] ?? 0;
		for (const input of tagInputs) {
			input.checked = input.value === (state.tag ?? '');
			setCount(input, input.value ? (tags[input.value] ?? 0) : inGallery);
		}
	}

	const filters =
		state.tech.length +
		(state.pricing?.length ?? 0) +
		(state.category ? 1 : 0) +
		(state.tag ? 1 : 0) +
		(state.added ? 1 : 0);
	badge.textContent = String(filters);
	badge.hidden = filters === 0;

	renderActives(words, techs, visible);
	renderTechList();
	saveState();
}

function saveState() {
	const url = location.pathname + stateToSearch(state) + location.hash;
	if (url !== location.pathname + location.search + location.hash) {
		history.replaceState(history.state, '', url);
	}
}

function clearAll() {
	state.query = '';
	state.category = null;
	state.tag = null;
	state.tech = [];
	state.pricing = [];
	state.added = null;
	search.value = '';
	render();
	heading.focus();
}

function setPanelOpen(open: boolean) {
	side.toggleAttribute('data-collapsed', !open);
	toggle.setAttribute('aria-expanded', String(open));
	showResults.hidden = !open;
}

search.addEventListener('input', () => {
	state.query = search.value;
	render();
});

for (const input of categoryInputs) {
	input.addEventListener('change', () => {
		state.category = input.value || null;
		state.tag = null;
		render();
	});
}

for (const input of addedInputs) {
	input.addEventListener('change', () => {
		state.added = ADDED_RANGES.find((range) => range === input.value) ?? null;
		render();
	});
}

// Cambiar el orden no toca los filtros ni mueve el foco.
sortSelect.addEventListener('change', () => {
	state.sort = SORT_MODES.find((mode): mode is SortMode => mode === sortSelect.value) ?? 'relevance';
	applySort();
	render();
});

for (const input of tagInputs) {
	input.addEventListener('change', () => {
		state.tag = input.value || null;
		render();
	});
}

for (const input of priceInputs) {
	input.addEventListener('change', () => {
		const others = (state.pricing ?? []).filter((price) => price !== input.value);
		state.pricing = input.checked ? [...others, input.value] : others;
		render();
	});
}

for (const input of techInputs) {
	input.addEventListener('change', () => {
		state.tech = input.checked
			? [...state.tech, input.value]
			: state.tech.filter((tech) => tech !== input.value);
		render();
	});
}

techFilter.addEventListener('input', renderTechList);

techMore?.addEventListener('click', () => {
	techListOpen = !techListOpen;
	if (!techListOpen) techFilter.value = '';
	renderTechList();
	if (techListOpen) techFilter.focus();
});

toggle.addEventListener('click', () => {
	setPanelOpen(toggle.getAttribute('aria-expanded') !== 'true');
});

showResults.addEventListener('click', () => {
	setPanelOpen(false);
	heading.focus();
});

document.addEventListener('click', (event) => {
	if ((event.target as Element).closest('[data-clear]')) clearAll();
});

// El HTML trae todas las fichas y el filtro se aplica después: si el navegador restaurara
// el scroll al volver, lo haría sobre una lista más larga que la que se dejó y quedaría
// desplazado. Por eso el directorio guarda su scroll y lo repone ya filtrado.
// Cada entrada del historial lleva su propia clave en history.state (saveState la conserva
// al pasar history.state a replaceState), así dos entradas de `/` no se pisan el scroll.
function newScrollKey(): string {
	return typeof crypto !== 'undefined' && 'randomUUID' in crypto
		? crypto.randomUUID()
		: `${Date.now()}-${Math.random()}`;
}
const scrollKey: string = history.state?.scrollKey ?? newScrollKey();
if (history.state?.scrollKey !== scrollKey) history.replaceState({ ...history.state, scrollKey }, '');
const SCROLL_KEY = `directorio:scroll:${scrollKey}`;
history.scrollRestoration = 'manual';

function saveScroll() {
	try {
		sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ search: location.search, y: scrollY }));
	} catch {
		// Sin sessionStorage no hay nada que reponer al volver.
	}
}
// Se guarda al hacer scroll y al hacer clic (antes de seguir un enlace), no en pagehide:
// al salir el diseño ya puede haber cambiado (en móvil el documento encoge antes de
// pagehide y scrollY deja de ser lo que se veía). El clic guarda al instante; el scroll,
// como mucho una vez por fotograma.
let scrollFrame = 0;
addEventListener(
	'scroll',
	() => {
		if (scrollFrame) return;
		scrollFrame = requestAnimationFrame(() => {
			scrollFrame = 0;
			saveScroll();
		});
	},
	{ passive: true },
);
document.addEventListener('click', saveScroll, true);

const navType = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
const returning = navType === 'back_forward' || navType === 'reload';

function savedScroll(): number | null {
	if (!returning) return null;
	try {
		const saved = JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? 'null');
		// `search` es solo una comprobación: la clave ya identifica la entrada.
		return saved?.search === location.search && typeof saved.y === 'number' ? saved.y : null;
	} catch {
		return null;
	}
}

// El estado sale de la URL; el navegador puede restaurar el formulario al volver atrás.
search.value = state.query;
sortSelect.value = state.sort;
applySort();
render();
clearTimeout(announceTimer);
// Al volver o recargar sin valor guardado (sin sessionStorage, o una entrada creada antes
// de este script) se va arriba de forma explícita: si el navegador alcanzó a restaurar
// antes de 'manual', lo hizo sobre la lista sin filtrar y la posición no significaría nada.
const restoreY = savedScroll();
if (restoreY !== null) scrollTo(0, restoreY);
else if (returning) scrollTo(0, 0);
