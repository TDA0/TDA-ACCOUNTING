// The line in the balance card: the balance at the end of each of the last 30 days.
// A slider lies over it, so a finger, the mouse and the arrow keys all pick a day.
import { dailyBalances } from '../../domain/daily-balances.js';
import { translate } from '../../i18n/index.js';
import { drawCharts } from '../../components/motion.js';
import { $, fmtByCurrency } from '../../utils/format.js';

const DAYS = 30;
const DATE = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
let currency = null; // chosen by the person; until then the one that moved
let days = [];
let points = []; // share of the height from the top, one for each day

const valueOf = (day) => day[currency.toLowerCase()];
const moved = (key) => days.some((day) => Math.abs(day[key] - days[0][key]) >= 0.005);

function showDay(index) {
  const last = index === DAYS - 1;
  $('ov-line-day').textContent = last ? 'Now' : DATE.format(days[index].day);
  $('ov-line-value').textContent = fmtByCurrency(valueOf(days[index]), currency);
  const chart = $('ov-line');
  chart.style.setProperty('--x', index / (DAYS - 1));
  chart.style.setProperty('--y', points[index]);
  chart.classList.toggle('is-picking', !last);
  const slider = $('ov-line-slider');
  slider.value = index;
  slider.setAttribute('aria-valuetext', `${translate($('ov-line-day').textContent)}: ${fmtByCurrency(valueOf(days[index]), currency)}`);
}

export function renderBalanceLine(now) {
  days = dailyBalances(now, DAYS);
  if (!currency || !$('ov-line-toggle').dataset.chosen) currency = !moved('usd') && moved('lbp') ? 'LBP' : 'USD';
  $('ov-line-toggle').querySelectorAll('button').forEach((button) => {
    button.classList.toggle('on', button.dataset.c === currency);
    button.setAttribute('aria-pressed', button.dataset.c === currency);
  });
  const values = days.map(valueOf);
  const low = Math.min(...values), high = Math.max(...values);
  // A balance that never moved is a level line through the middle.
  points = values.map((value) => (high - low < 0.005 ? 0.5 : +((high - value) / (high - low)).toFixed(4)));
  const line = points.map((y, i) => `${i ? 'L' : 'M'}${+(i / (DAYS - 1) * 100).toFixed(2)} ${+(y * 100).toFixed(2)}`).join('');
  const chart = $('ov-line');
  const changed = chart.dataset.line !== line;
  if (changed) {
    chart.dataset.line = line;
    $('ov-line-stroke').setAttribute('d', line);
    $('ov-line-area').setAttribute('d', `${line}V130H0Z`);
  }
  const difference = values.at(-1) - values[0];
  $('ov-line-change').textContent = Math.abs(difference) < 0.005 ? 'No change in 30 days'
    : `${difference > 0 ? '+' : ''}${fmtByCurrency(difference, currency)} in 30 days`;
  $('ov-line-start').textContent = DATE.format(days[0].day);
  showDay(DAYS - 1);
  if (changed) drawCharts(chart.parentElement);
}

export function setupBalanceLine() {
  const slider = $('ov-line-slider');
  const backToNow = () => showDay(DAYS - 1);
  slider.max = DAYS - 1;
  slider.addEventListener('input', () => showDay(Number(slider.value)));
  slider.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const box = slider.getBoundingClientRect();
    const across = (event.clientX - box.left) / box.width;
    const share = document.documentElement.dir === 'rtl' ? 1 - across : across;
    showDay(Math.round(Math.min(1, Math.max(0, share)) * (DAYS - 1)));
  });
  slider.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') backToNow(); });
  slider.addEventListener('blur', backToNow);
  $('ov-line-toggle').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    currency = button.dataset.c;
    $('ov-line-toggle').dataset.chosen = '1';
    renderBalanceLine(new Date());
  });
}
