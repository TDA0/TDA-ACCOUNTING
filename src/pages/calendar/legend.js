// The activities of the month or year shown, below the calendar. Pressing one shows only its days.
import { activityTypeById, countActivityInstances } from '../../domain/activities.js';
import { countBirthdays } from '../../domain/birthdays.js';
import { state } from '../../state.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { BIRTHDAY, dateOf, daysIn } from './day-marks.js';

let only = null; // the activity whose days are shown, if one was pressed
export const shownOnly = () => only;

function kindsWithDays({ year, month, view }) {
  const isYear = view === 'year';
  const birthdays = countBirthdays(isYear ? dateOf(year, 0, 1) : dateOf(year, month, 1), isYear ? dateOf(year, 11, 31) : dateOf(year, month, daysIn(year, month)));
  return [
    ...state.activityTypes.map((type) => ({ ...type, days: countActivityInstances(type.id, isYear ? { year } : { year, month }) })),
    { id: BIRTHDAY, icon: '🎂', name: 'Birthdays', color: '#D9A021', days: birthdays.family + birthdays.friend + birthdays.mine },
  ].filter(({ id, days }) => days > 0 || id === only);
}

export function renderLegend(shown) {
  if (only !== BIRTHDAY && !activityTypeById(only)) only = null; // the type was deleted
  const legend = $('actcal-legend');
  const hadFocus = legend.contains(document.activeElement) && document.activeElement.dataset.kind;
  legend.innerHTML = kindsWithDays(shown).map(({ id, icon, name, color, days }) => `
    <button aria-pressed="${id === only}" class="kind" data-kind="${escapeHtml(id)}" style="--c:${safeColor(color)}" type="button">
      <span class="actchip" data-saved>${escapeHtml(icon)}</span>
      <span${id === BIRTHDAY ? '' : ' data-saved'}>${escapeHtml(name)}</span> <b>${days}</b>
    </button>`).join('') || '<p class="hint">Nothing marked here yet. Tap a day to start.</p>';
  if (hadFocus) [...legend.children].find((b) => b.dataset.kind === hadFocus)?.focus({ preventScroll: true });
  showOnlyChosen();
}

/* Days without the chosen activity step back. */
function showOnlyChosen() {
  const grid = $('actcal-grid-wrap');
  grid.classList.toggle('filtered', only !== null);
  grid.querySelectorAll('[data-kinds]').forEach((cell) => cell.classList.toggle('match', cell.dataset.kinds.split(' ').includes(only)));
}

export function setupLegend(redrawYear) {
  $('actcal-legend').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    only = button.dataset.kind === only ? null : button.dataset.kind;
    for (const other of $('actcal-legend').querySelectorAll('button')) other.setAttribute('aria-pressed', String(other.dataset.kind === only));
    showOnlyChosen();
    redrawYear();
  });
}
