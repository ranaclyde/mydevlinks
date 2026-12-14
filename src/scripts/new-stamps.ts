import { isNew, todayLocal } from '../lib/news';

// El build deja cada sello "Nuevo" mostrado u oculto según su fecha; aquí se recalcula con la fecha del visitante.
const today = todayLocal();
for (const stamp of document.querySelectorAll<HTMLElement>('[data-new-stamp]')) {
	stamp.hidden = !isNew(stamp.dataset.added ?? '', today);
}
