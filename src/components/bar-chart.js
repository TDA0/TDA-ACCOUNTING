// The bar chart every page uses: a scale with grid lines, a name under every group
// and, above the bars, the exact amounts of the group that is selected.
import { MONTH_NAMES } from '../state.js';
import { fmtByCurrency } from '../utils/format.js';
import { drawCharts } from './motion.js';

// ---- groups: what stands under the bars ----
// `label` is the text; `letter` and `digit` replace it where the column is narrow
// (Arabic has no one-letter months). `sub` is a second line, shown where it changes.
// `wide` keeps a column as wide as its text needs; the chart scrolls when they do not all fit.
// Made once, because a chart of a year names 365 days.
const DAY_MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const WHOLE_DATE = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const dayMonth = (d) => DAY_MONTH.format(d);
const shortMonth = (d) => MONTH_NAMES[d.getMonth()].slice(0, 3);

export const dayGroup = (d) => ({
  name: WHOLE_DATE.format(d),
  label: String(d.getDate()),
  sub: shortMonth(d),
});
export const weekdayGroup = (d) => ({
  ...dayGroup(d),
  label: d.toLocaleDateString('en-US', { weekday: 'short' }),
  sub: String(d.getDate()),
});
export const weekGroup = (start) => {
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return { name: `${dayMonth(start)} – ${dayMonth(end)}`, label: String(start.getDate()), sub: shortMonth(start) };
};
export const monthGroup = (d) => ({
  name: MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear(),
  label: shortMonth(d),
  letter: MONTH_NAMES[d.getMonth()][0],
  digit: d.getMonth() + 1,
  sub: String(d.getFullYear()),
});
export const yearGroup = (year) => ({ name: String(year), label: String(year), wide: true });

// ---- scale ----
// Three to six round steps that hold every value; `whole` is for counting people, not money.
export function chartScale(values, { whole = false } = {}) {
  const top = Math.max(0, ...values), bottom = Math.min(0, ...values);
  const raw = (top - bottom || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].find((n) => n * power >= raw * 0.999) * power;
  if (whole) step = Math.max(1, Math.ceil(step));
  const up = Math.ceil(top / step - 1e-9), down = Math.ceil(-bottom / step - 1e-9);
  return { top: up * step, span: (up + down) * step, ticks: Array.from({ length: up + down + 1 }, (_, i) => (up - i) * step) };
}

export function tickText(value, currency) {
  const size = Math.abs(value);
  const [unit, letter] = size >= 1e6 ? [1e6, 'M'] : size >= 1e3 ? [1e3, 'K'] : [1, ''];
  const digits = (size / unit).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return (value < 0 ? '-' : '') + (currency === 'USD' ? '$' : '') + digits + letter;
}

// ---- drawing ----
const some = (v) => Math.abs(v) >= 0.005; // anything smaller shows as 0.00
const charts = new WeakMap(); // element -> { groups, series, format, selected, chosen }

function readoutHtml({ groups, series, format, selected }) {
  const group = groups[selected];
  return `<b class="chart-name">${group.name}</b>` + series.map((s, i) =>
    `<span class="chart-value"><i class="${s.kind}"></i><span>${s.name}</span> <b>${format(group.values[i])}</b></span>`).join('');
}

function select(el, index, chosen = true) {
  const chart = charts.get(el);
  if (!chart?.groups[index]) return;
  Object.assign(chart, { selected: index, chosen });
  el.querySelectorAll('.bar-col').forEach((col, i) => {
    col.setAttribute('aria-pressed', i === index);
    col.tabIndex = i === index ? 0 : -1;
  });
  el.querySelector('.chart-readout').innerHTML = readoutHtml(chart);
}

function listen(el) {
  const indexOf = (event) => {
    const col = event.target.closest('.bar-col');
    return col ? [...col.parentElement.querySelectorAll('.bar-col')].indexOf(col) : -1;
  };
  el.addEventListener('click', (event) => select(el, indexOf(event)));
  el.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'mouse') select(el, indexOf(event));
  });
  el.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const from = indexOf(event);
    if (!step || from < 0) return;
    event.preventDefault();
    const { groups } = charts.get(el);
    const to = from + (document.documentElement.dir === 'rtl' ? -step : step);
    select(el, Math.max(0, Math.min(groups.length - 1, to)));
    el.querySelector('.bar-col[aria-pressed="true"]').focus();
  });
}

// groups: [{ name, label, letter?, digit?, sub?, wide?, values }], one value per series.
// startAt: the group selected at first, the 'latest' with an amount or the 'largest'.
// series: [{ kind: 'inc' | 'exp' | 'net', name }]. currency: 'USD', 'LBP' or none for counts.
export function renderBarChart(el, { groups, series, currency, everySub = false, startAt = 'latest', empty = 'No entries for this period yet.' }) {
  const before = charts.get(el);
  const values = groups.flatMap((g) => g.values);
  if (!values.some(some)) {
    el.innerHTML = `<div class="empty">${empty}</div>`;
    if (before) before.groups = [];
    return;
  }
  const format = currency ? (n) => fmtByCurrency(n, currency) : String;
  const { top, span, ticks } = chartScale(values, { whole: !currency });
  const share = (v) => +(v / span).toFixed(5);
  const bar = (v, kind) => `<i class="bar ${some(v) ? kind : 'none'}${v < 0 ? ' neg' : ''}"${!some(v) ? '' : ` style="--t:${share(top - Math.max(v, 0))};--h:${share(Math.abs(v))}"`}></i>`;
  // A second line that changes at once would run into the first one, so that one is left out.
  const subOf = (g, i) => everySub || g.sub !== groups[i - 1]?.sub && !(i === 0 && groups.length > 2 && groups[1].sub !== g.sub) ? g.sub || '' : '';
  const subs = groups.map(subOf);
  // Month names one or two columns apart may be longer than that (كانون الأول), so their columns grow with them.
  const crowded = (i) => subs[i] && [-2, -1, 1, 2].some((step) => subs[i + step]);
  const column = (g, i) => `
    <button aria-label="${g.name}" class="bar-col${crowded(i) ? ' bar-col--grows' : ''}" type="button">
      <span class="bar-pair">${series.map((s, k) => bar(g.values[k], s.kind)).join('')}</span>
      <span class="bl${g.letter ? ' bl--short' : ''}"${g.letter ? ` data-digit="${g.digit}" data-letter="${g.letter}"` : ''}><span>${g.label}</span></span>
      ${groups[0].sub ? `<span class="bl-sub">${subs[i]}</span>` : ''}
    </button>`;
  const oldScroll = el.querySelector('.chart-scroll')?.scrollLeft;
  el.innerHTML = `
    <div class="chart-readout"></div>
    <div class="chart-body" style="--z:${share(top)}">
      <div class="chart-axis" translate="no">${ticks.map((v) => `<span style="--t:${share(top - v)}">${tickText(v, currency)}</span>`).join('')}</div>
      <div class="chart-scroll">
        <div class="bars bars--${series.length}${groups[0].letter ? ' bars--months' : ''}${groups[0].wide ? ' bars--wide' : ''}" style="--n:${groups.length}">
          ${ticks.map((v) => `<i class="chart-grid${v === 0 ? ' zero' : ''}" style="--t:${share(top - v)}"></i>`).join('')}
          ${groups.map(column).join('')}
        </div>
      </div>
    </div>`;
  const same = before && before.groups.length === groups.length && before.groups.every((g, i) => g.name === groups[i].name);
  const first = startAt === 'largest'
    ? groups.findIndex((g) => g.values.includes(Math.max(...values)))
    : groups.findLastIndex((g) => g.values.some(some));
  // What the person chose stays selected when the same chart is drawn again.
  const kept = Boolean(same && before.chosen);
  const changed = !same || before.values.some((v, i) => v !== values[i]);
  charts.set(el, { groups, series, format, values });
  if (!before) listen(el);
  select(el, kept ? before.selected : first, kept);
  whenDrawn(() => {
    // A long chart opens at its newest end, or where the selected group is.
    const scroller = el.querySelector('.chart-scroll');
    if (!scroller) return; // drawn again meanwhile, without amounts
    if (kept) scroller.scrollLeft = oldScroll ?? 0;
    else {
      const box = scroller.getBoundingClientRect(), col = el.querySelector('[aria-pressed="true"]').getBoundingClientRect();
      if (col.left < box.left) scroller.scrollLeft -= box.left - col.left;
      else if (col.right > box.right) scroller.scrollLeft += col.right - box.right;
    }
    if (changed) drawCharts(el);
  });
}

// Measuring makes the browser lay out the whole page. Everything that is being
// drawn now goes first, so a page with several charts is laid out once and not
// once per chart. It is still done before anything shows on the screen.
let waiting = [];
function whenDrawn(measure) {
  if (!waiting.length) queueMicrotask(() => {
    const all = waiting;
    waiting = [];
    all.forEach((run) => run());
  });
  waiting.push(measure);
}
