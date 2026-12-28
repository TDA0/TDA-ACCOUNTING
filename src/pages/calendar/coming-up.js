// The Coming up card: the next holidays and birthdays. Pressing one opens its day on the calendar.
import { showFirst } from '../../components/show-all.js';
import { dayRecord } from '../../domain/activities.js';
import { isMine, upcomingBirthdays } from '../../domain/birthdays.js';
import { holidayNames } from '../../domain/holidays.js';
import { MONTH_NAMES, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, isoLocal, todayISO } from '../../utils/format.js';
import { holidayColor } from './day-holidays.js';

const AHEAD = 60; // days
const SHOWN = 4;

function comingUp() {
  const today = todayISO();
  const last = new Date(today + 'T00:00:00');
  last.setDate(last.getDate() + AHEAD);
  const daysTo = (date) => Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
  const holidays = Object.keys(state.activityRecords)
    .filter((date) => date >= today && date <= isoLocal(last) && dayRecord(date)?.activities?.includes('holiday'))
    .flatMap((date) => {
      const names = holidayNames(dayRecord(date));
      const day = { date, days: daysTo(date), color: holidayColor() };
      return names.length ? names.map((name) => ({ ...day, name: `<span data-saved>${escapeHtml(name)}</span>`, kind: 'Holiday' }))
        : [{ ...day, name: '<span>Holiday</span>' }];
    });
  const birthdays = upcomingBirthdays(today, AHEAD).map(({ birthday, date, days, age }) => ({
    date, days, age, color: '#D9A021', mine: isMine(birthday),
    name: isMine(birthday) ? '<span>Your birthday</span>' : `<bdi translate="no">${escapeHtml(birthday.name)}</bdi>`,
    kind: isMine(birthday) ? '' : 'Birthday',
  }));
  return [...holidays, ...birthdays].sort((a, b) => a.days - b.days);
}

function rowHtml({ date, days, age, name, kind, color, mine }) {
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  const facts = [kind, when, age ? `turns ${age}` : ''].filter(Boolean);
  return `
    <button class="coming__row${days === 0 ? ' now' : ''}${mine ? ' mine' : ''}" data-date="${date}" style="--c:${color}" type="button">
      <span class="coming__date"><b>${Number(date.slice(8))}</b><span>${MONTH_NAMES[Number(date.slice(5, 7)) - 1].slice(0, 3)}</span></span>
      <span class="coming__words">
        <strong>${name}</strong>
        <span class="coming__facts">${facts.map((fact) => `<span>${fact}</span>`).join('')}</span>
      </span>
    </button>`;
}

export function renderComingUp() {
  const list = $('coming-list');
  list.innerHTML = comingUp().map(rowHtml).join('')
    || '<p class="hint">Nothing in the next 60 days. Add holidays and birthdays with the buttons at the end of this page.</p>';
  showFirst(list, [...list.querySelectorAll('.coming__row')], SHOWN);
}

export function setupComingUp(openDay) {
  $('coming-list').addEventListener('click', (event) => {
    const row = event.target.closest('.coming__row');
    if (row) openDay(row.dataset.date);
  });
}
