// Under the form: the dates the recurring transaction will be added on, as they are chosen.
import { addDays, datesToCome, dayName } from '../../domain/recurring-dates.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, todayISO } from '../../utils/format.js';

const FIRST = 3;

/* rule: { nextDate, startDate, endDate, frequency } as it would be saved now. */
export function showSchedule(rule) {
  const today = todayISO();
  const wrong = rule.endDate && rule.endDate < rule.startDate;
  const due = wrong ? 0 : datesToCome(rule, addDays(today, 1), 2000).length;
  const dates = wrong ? [] : datesToCome(rule, '9999-12-31', due + FIRST).slice(due);
  const html = `${dates.length ? `<p>Coming dates</p><ul class="rec-chips">${dates.map((date) => `<li>${escapeHtml(dayName(date, { today }))}</li>`).join('')}</ul>` : ''}
    ${due ? `<p class="rec-preview__due">${due === 1 ? '1 entry is due by today. It is added when you save.' : `${due} entries are due by today. They are added when you save.`}</p>` : ''}
    ${wrong ? '<p class="rec-preview__wrong">End date must be on or after the start date</p>' : ''}`;
  if ($('rec-preview').dataset.shown === html) return;
  $('rec-preview').dataset.shown = html;
  $('rec-preview').innerHTML = html;
}
