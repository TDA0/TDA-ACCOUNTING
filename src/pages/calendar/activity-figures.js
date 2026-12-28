// The figures below the calendar: days per activity in the month and year shown, and the gym card.
import { showFigure } from '../../components/counting.js';
import { activityTypeById, countActivityInstances, dayRecord, enabledActivityTypes, gymStreaks } from '../../domain/activities.js';
import { icon } from '../../icons/icons.js';
import { MONTH_NAMES } from '../../state.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { $, isoLocal } from '../../utils/format.js';
import { actCalState } from './calendar.js';

// Always listed, also when their type was turned off or deleted: the days keep them.
// The other types are listed in the years they were used.
const ALWAYS = {
  work: { icon: '💼', name: 'Work', color: '#2F6478' },
  dayoff: { icon: '🏖️', name: 'Day Off', color: '#A9803F' },
  holiday: { icon: '🎉', name: 'Holiday', color: '#9C4438' },
  gym: { icon: '🏋️', name: 'Gym', color: '#3E6B4F' },
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const rowHtml = ({ id, icon: mark, name, color }) => `
  <tr data-id="${escapeHtml(id)}" style="--c:${safeColor(color)}">
    <th scope="row"><span class="ic-badge" aria-hidden="true" data-saved>${escapeHtml(mark)}</span><span data-saved>${escapeHtml(name)}</span></th>
    <td><div class="track" aria-hidden="true"><div class="fill"></div></div></td>
    <td class="num"></td>
    <td class="num"></td>
  </tr>`;

/* The rows stay on the page while the month changes, so bars and figures move from the old amount to the new. */
let drawn = '';
function renderTotals() {
  const { year, month } = actCalState;
  const types = [
    ...Object.entries(ALWAYS).map(([id, look]) => ({ ...look, ...activityTypeById(id), id })),
    ...enabledActivityTypes().filter(({ id }) => !Object.hasOwn(ALWAYS, id) && countActivityInstances(id, { year })),
  ];
  const html = types.map(rowHtml).join('');
  if (html !== drawn) { $('actstat-rows').innerHTML = html; drawn = html; }
  $('actstat-month').textContent = MONTH_NAMES[month];
  $('actstat-year').textContent = year;
  const days = new Date(year, month + 1, 0).getDate();
  types.forEach(({ id }, i) => {
    const row = $('actstat-rows').rows[i];
    const inMonth = countActivityInstances(id, { year, month }), inYear = countActivityInstances(id, { year });
    row.classList.toggle('none', !inYear);
    row.querySelector('.fill').style.width = `${Math.min(100, (inMonth / days) * 100)}%`;
    showFigure(row.cells[2], String(inMonth));
    showFigure(row.cells[3], String(inYear));
  });
}

function renderGym() {
  const { current, longest, daysWithout } = gymStreaks();
  showFigure($('gym-current'), String(current));
  $('gym-flame').classList.toggle('lit', current > 0);
  $('gym-longest').textContent = longest;
  $('gym-without').textContent = daysWithout ?? '—';
  $('gym-week').innerHTML = Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - 6 + i);
    const done = dayRecord(isoLocal(day))?.activities?.includes('gym');
    return `<li${done ? ' class="done"' : ''}><span>${WEEKDAYS[day.getDay()]}</span><i>${done ? `${icon('check')}<span class="visually-hidden">Gym</span>` : ''}</i></li>`;
  }).join('');
}

export function renderActivityStats() {
  renderTotals();
  renderGym();
}
