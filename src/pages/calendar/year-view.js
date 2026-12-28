// The whole year at once: twelve small months. Pressing one opens it.
import { MONTH_NAMES } from '../../state.js';
import { dateOf, dayColor, daysIn, placesBefore } from './day-marks.js';

function monthHtml(year, month, today, only) {
  let marked = 0;
  const days = Array.from({ length: daysIn(year, month) }, (_, i) => {
    const date = dateOf(year, month, i + 1);
    const color = dayColor(date, only);
    if (color) marked++;
    const start = i === 0 ? `grid-column-start:${placesBefore(year, month) + 1};` : '';
    return `<i${date === today ? ' class="now"' : ''}${start || color ? ` style="${start}${color ? `--c:${color}` : ''}"` : ''}${color ? ' data-on' : ''}></i>`;
  }).join('');
  return `
    <button class="mini${today.startsWith(dateOf(year, month, 1).slice(0, 7)) ? ' current' : ''}" data-month="${month}" type="button">
      <span class="mini__name">${MONTH_NAMES[month]}</span>
      <span class="mini__days" aria-hidden="true">${days}</span>
      <span class="mini__count">${marked === 1 ? '1 day' : `${marked} days`}</span>
    </button>`;
}
export const yearHtml = (year, today, only) => MONTH_NAMES.map((_, month) => monthHtml(year, month, today, only)).join('');
