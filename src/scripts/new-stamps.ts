import { NEW_DAYS, ageInDays, todayLocal } from '../lib/news';

// El build pinta "Nuevo" con su propia fecha; aquí se oculta si, con la fecha del visitante, ya pasaron los días.
const today = todayLocal();
for (const stamp of document.querySelectorAll<HTMLElement>('[data-new-stamp]')) {
	if (ageInDays(stamp.dataset.added ?? '', today) >= NEW_DAYS) stamp.hidden = true;
}
