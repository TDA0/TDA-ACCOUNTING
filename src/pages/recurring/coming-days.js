// The green card on the Recurring page: what comes in and goes out over the next 30 days.
// A slider lies over the days, so a finger, the mouse and the arrow keys all pick one.
import { showFigure } from '../../components/counting.js';
import { dayName, daysAway } from '../../domain/recurring-dates.js';
import { comingDays, sumOfDays } from '../../domain/recurring-plan.js';
import { translate } from '../../i18n/index.js';
import { state } from '../../state.js';
import { $, CURRENCIES, fmtByCurrency, todayISO } from '../../utils/format.js';
import { nameHtml } from './rule-row.js';

const DAYS = 30;
const MOST_MARKS = 4; // on one day; the words above the days name them all
let days = [];
let picked = 0;
let byHand = false; // the person picked it; otherwise it is the first one with a payment
let pressed = false; // a finger or the mouse is on the days

const signed = (amount, currency) => (amount > 0 ? '+' : '') + fmtByCurrency(amount, currency);
/* One line for each currency that has money in it, dollars when there is none at all. */
function amountsHtml(amounts) {
  const used = CURRENCIES.filter((currency) => amounts[currency]);
  return (used.length ? used : ['USD']).map((currency) => `<span>${fmtByCurrency(amounts[currency], currency)}</span>`).join('');
}

function showDay(index) {
  picked = index;
  const day = days[index];
  const sums = CURRENCIES.flatMap((currency) => [signed(day.in[currency], currency), signed(-day.out[currency], currency)])
    .filter((text) => /[1-9]/.test(text));
  $('rec-day-name').textContent = dayName(day.date);
  $('rec-day-away').textContent = daysAway(days[0].date, day.date);
  $('rec-day-sum').innerHTML = sums.map((text) => `<span class="${text.startsWith('-') ? 'out' : 'in'}">${text}</span>`).join(' ');
  $('rec-day-names').innerHTML = day.payments.length
    ? day.payments.map(nameHtml).join('')
    : 'Nothing is due';
  [...$('rec-days-marks').children].forEach((column, i) => column.classList.toggle('is-picked', i === index));
  $('rec-days-slider').setAttribute('aria-valuetext', [
    translate(dayName(day.date)), ...day.payments.map((rule) => `${rule.name || rule.category} ${fmtByCurrency(rule.amount, rule.currency)}`),
  ].join(', ') + (day.payments.length ? '' : ': ' + translate('Nothing is due')));
}

/* The days are narrow for a finger, so one beside a day with a payment picks that day. */
function nearest(index) {
  if (!pressed || days[index].payments.length) return index;
  return [index - 1, index + 1].find((i) => days[i]?.payments.length) ?? index;
}

export function renderComingDays() {
  $('rec-coming').hidden = !state.recurring.length;
  if (!state.recurring.length) return;
  const keep = byHand && days[picked]?.date;
  days = comingDays(state.recurring, todayISO(), DAYS);
  const sum = sumOfDays(days);
  const count = days.reduce((n, day) => n + day.payments.length, 0);

  const used = CURRENCIES.filter((currency) => sum.in[currency] || sum.out[currency]);
  const [first = 'USD', second] = used;
  const net = (currency) => signed(sum.in[currency] - sum.out[currency], currency);
  showFigure($('rec-net'), net(first));
  $('rec-net').parentElement.classList.toggle('is-negative', sum.in[first] < sum.out[first]);
  $('rec-net-second').hidden = !second;
  if (second) showFigure($('rec-net-second'), net(second));
  $('rec-coming-count').textContent = count === 0 ? 'Nothing is due in the next 30 days' : count === 1 ? '1 payment to come' : `${count} payments to come`;
  showFigure($('rec-in'), amountsHtml(sum.in));
  showFigure($('rec-out'), amountsHtml(sum.out));
  const active = days.length && state.recurring.filter((rule) => rule.active).length;
  $('rec-active').textContent = `${active} of ${state.recurring.length}`;

  $('rec-days-marks').innerHTML = days.map(({ payments }) => {
    const marks = payments.slice(0, MOST_MARKS).map((rule) => `<i class="due-mark due-mark--${rule.type === 'expense' ? 'out' : 'in'}"></i>`);
    return `<div class="rec-day-col${payments.length ? ' has-due' : ''}">${marks.join('')}</div>`;
  }).join('');
  $('rec-days-end').textContent = dayName(days.at(-1).date);
  // The day that was being looked at, else the first one with a payment.
  const again = days.findIndex((day) => day.date === keep && day.payments.length);
  const start = again !== -1 ? again : Math.max(0, days.findIndex((day) => day.payments.length));
  byHand = again !== -1;
  $('rec-days-slider').value = start;
  showDay(start);
}

export function setupComingDays() {
  const slider = $('rec-days-slider');
  slider.addEventListener('pointerdown', () => { pressed = true; });
  for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { pressed = false; });
  slider.addEventListener('input', () => { byHand = true; showDay(nearest(Number(slider.value))); });
  slider.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || pressed) return;
    const box = slider.getBoundingClientRect();
    const across = (event.clientX - box.left) / box.width;
    const share = document.documentElement.dir === 'rtl' ? 1 - across : across;
    const index = Math.min(DAYS - 1, Math.max(0, Math.floor(share * DAYS)));
    if (index !== picked) { byHand = true; slider.value = index; showDay(index); }
  });
}
