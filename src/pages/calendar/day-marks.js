// What a day of the activity calendar shows, for the month, the year and the filter below them.
import { activityTypeById, dayRecord } from '../../domain/activities.js';
import { birthdaysOn, isMyBirthday } from '../../domain/birthdays.js';
import { dayNote } from '../../domain/holidays.js';
import { icon } from '../../icons/icons.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { birthdayChipHtml } from './birthdays.js';
import { holidayChipHtml, holidayColor } from './day-holidays.js';

export const BIRTHDAY = 'birthday'; // stands beside the activity ids in the filter
const PLACES = 4; // two and two on a phone

const pad = (n) => String(n).padStart(2, '0');
export const dateOf = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
export const daysIn = (year, month) => new Date(year, month + 1, 0).getDate();
/* Empty places before the 1st, with Monday first. */
export const placesBefore = (year, month) => (new Date(year, month, 1).getDay() + 6) % 7;

const activitiesOn = (date) => dayRecord(date)?.activities || [];
export const kindsOn = (date) => (birthdaysOn(date).length ? [...activitiesOn(date), BIRTHDAY] : activitiesOn(date));
export const isMarked = (date) => kindsOn(date).length > 0 || !!dayNote(dayRecord(date));

function chipsHtml(date) {
  // Named holidays come first, like birthdays, so their mark isn't repeated here.
  const birthday = birthdayChipHtml(date), holidays = holidayChipHtml(date);
  const others = activitiesOn(date).filter((id) => !(holidays && id === 'holiday')).map(activityTypeById).filter(Boolean);
  const free = PLACES - Boolean(birthday) - Boolean(holidays);
  const shown = others.length > free ? others.slice(0, free - 1) : others;
  const chips = shown.map((t) => `<span class="actchip" style="--c:${safeColor(t.color)}" title="${escapeHtml(t.name)}"><span class="ic" data-saved>${escapeHtml(t.icon)}</span></span>`).join('');
  const more = others.length > shown.length ? `<span class="acmore">+${others.length - shown.length}</span>` : '';
  return birthday + holidays + chips + more;
}

export function dayHtml(date, { today, choosing, chosen }) {
  const note = dayNote(dayRecord(date)), kinds = kindsOn(date);
  const classes = ['actcal-cell',
    date === today && 'today',
    isMyBirthday(date) && 'my-birthday',
    kinds.includes('holiday') && 'holiday',
    chosen && 'bulk-selected'].filter(Boolean).join(' ');
  return `
    <div class="${classes}" data-date="${date}" data-kinds="${escapeHtml(kinds.join(' '))}" role="button" tabindex="0"${date === today ? ' aria-current="date"' : ''}${choosing ? ` aria-pressed="${chosen}"` : ''}>
      <span class="bulk-check">${icon('check')}</span>
      ${note ? `<span class="actcal-note-badge" title="${escapeHtml(note)}">${icon('note')}</span>` : ''}
      <span class="acn">${Number(date.slice(8))}</span>
      <div class="acdots">${chipsHtml(date)}</div>
    </div>`;
}

/* The colour of a day in the small months of the year, or '' for a day without a mark. */
export function dayColor(date, only) {
  const kinds = kindsOn(date);
  const kind = only ? kinds.find((id) => id === only)
    : [BIRTHDAY, 'holiday'].find((id) => kinds.includes(id)) ?? kinds.find(activityTypeById);
  if (!kind) return '';
  if (kind === BIRTHDAY) return 'var(--accent)';
  return kind === 'holiday' ? holidayColor() : safeColor(activityTypeById(kind)?.color);
}
