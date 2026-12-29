// Movement the pages share. It runs once, when something changes, and never on a
// device that asks for less motion. Nothing here decides what a page shows: without
// it, every page looks the same and only appears at once.
// The A4 report never moves, because its PDF is made from a picture of the page.

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
export const EASE_FAR = 'cubic-bezier(0.32, 0.72, 0, 1)'; // softer at the start, for what moves far

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const scrollStyle = () => (calm() ? 'auto' : 'smooth');

export function play(el, frames, options = {}) {
  if (calm() || document.hidden || !el.animate) return null;
  return el.animate(frames, { duration: 320, easing: EASE, fill: 'backwards', ...options });
}

/* The cards of a page, taken out of the columns they stand in. The A4 report is left alone. */
const partsOf = (box) => [...box.children].flatMap((el) => {
  if (el.matches('.columns, .stack')) return partsOf(el);
  return el.querySelector('.report-doc') || !el.getClientRects().length ? [] : [el];
});
// It starts faint rather than invisible, so pages opened one after the other never leave the screen empty.
const rise = (el, delay = 0) => play(el, [{ opacity: 0.25, translate: '0 16px' }, { opacity: 1, translate: '0 0' }], { delay, duration: 400 });

/* A page arrives from just below, one card after the other. Cards further down
   rise when they are scrolled to. */
export function enterPage(panel) {
  if (calm()) return;
  let i = 0;
  for (const part of partsOf(panel)) {
    if (inView(part)) rise(part, Math.min(i++, 6) * 35);
    else whenSeen(part, () => {
      // Only at the bottom edge: a card the eye is already on must not blink.
      if (part.getBoundingClientRect().top > innerHeight * 0.7) rise(part);
    });
  }
}

/* Moved to the side by x px, and cut off where the element ends, so nothing shows beside its card.
   more: px at its lower end that are not uncovered yet. */
export const aside = (x, more = 0) => ({ translate: `${x}px 0`, clipPath: `inset(0 ${Math.max(0, x)}px ${more}px ${Math.max(0, -x)}px)` });
/* What stands below this part in the same card. */
function below(el) {
  const end = el.getBoundingClientRect().bottom - 1, found = [];
  for (let part = el; part && !part.matches('.card'); part = part.parentElement) {
    for (let next = part.nextElementSibling; next; next = next.nextElementSibling) if (next.getBoundingClientRect().top >= end) found.push(next);
  }
  return el.closest('.card') ? found : [];
}
/* The next month, or any page of a calendar, comes in from its side: 1 right, -1 left.
   A month with more or fewer weeks takes what is below it along from the height before,
   and its card follows by itself (steady-cards.js). */
export function slideIn(el, side, height = el.offsetHeight) {
  el.getAnimations().forEach((turn) => turn.cancel()); // pressed again before the last month was in
  const more = el.offsetHeight - height;
  if (more) for (const part of below(el)) play(part, [{ translate: `0 ${-more}px` }, {}], { duration: 300, easing: EASE_FAR });
  play(el, [{ opacity: 0.3, ...aside(side * 36, Math.max(0, more)) }, { opacity: 1, ...aside(0) }], { duration: 300 });
}

/* Shakes a little: this still needs an answer. */
export const nudge = (el) => play(el, [0, -6, 6, -4, 4, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 360 });

/* A part of the page opens and moves what is below it down. space is what lies between it and the part before. */
export function unfold(el, space = 'var(--s4)') {
  // Its height may still change on the way, when a scroll bar comes or goes.
  const full = CSS.supports('interpolate-size: allow-keywords') ? 'auto' : `${el.offsetHeight}px`;
  return play(el, [
    { height: 0, minHeight: 0, paddingBlock: 0, marginBlockEnd: `calc(-1 * ${space})`, opacity: 0, overflow: 'clip' },
    { height: full, overflow: 'clip' },
  ], { duration: 340, easing: EASE_FAR });
}

/* Other content in the same part: it grows or shrinks to its new height. */
export function reshape(el, change) {
  const before = el.offsetHeight;
  change();
  play(el, [{ height: `${before}px`, overflow: 'clip' }, { height: `${el.offsetHeight}px`, overflow: 'clip' }], { duration: 300, easing: EASE_FAR });
}

/* A price or another figure from outside: a new one comes up in the place of the old one. */
const figures = new WeakMap(); // element -> the words given to it, before they were translated
export function renew(el, text) {
  if (figures.get(el) === text) return;
  const first = !figures.has(el);
  figures.set(el, text);
  el.textContent = text;
  if (el.getClientRects().length) play(el, first ? [{ opacity: 0 }, {}] : [{ opacity: 0, translate: '0 0.45em' }, {}], { duration: 380 });
}

/* The new look of the whole screen spreads from what was pressed. A fade would pass
   through a grey on which no word can be read. */
export function spreadFrom(el, change) {
  if (calm() || document.hidden || !document.startViewTransition) { change(); return; }
  const box = el.getBoundingClientRect();
  const x = box.left + box.width / 2, y = box.top + box.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(change).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
      { duration: 480, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' },
    );
  }, () => {}); // pressed again meanwhile: the change is made, only without this
}

/* Folds a deleted row away. Resolves when the list can be drawn without it. */
export function foldAway(row) {
  if (!row?.getClientRects().length) return Promise.resolve();
  const space = parseFloat(getComputedStyle(row.parentElement).rowGap) || 0;
  const folding = play(row, [
    { height: `${row.offsetHeight}px`, opacity: 1, overflow: 'hidden' },
    { height: 0, minHeight: 0, paddingBlock: 0, marginBlockEnd: `${-space}px`, opacity: 0, overflow: 'hidden' },
  ], { duration: 220, fill: 'both' });
  // The timer covers a tab that goes to the background, where animations stop.
  return folding ? Promise.race([folding.finished, new Promise((done) => { setTimeout(done, 300); })]) : Promise.resolve();
}

// ---------- charts ----------
const CHARTS = '.chart-body, .donut, .ring, .bill-steps, .track, ' +
  '.budget-track, .budget-today, .month-days, .balance-line, .account-line, .cascade, .actcal-grid, .cal-grid, .cal-month-grid, .due-days';

function draw(chart) {
  if (chart.matches('.chart-body')) {
    chart.querySelectorAll('.bar:not(.none)').forEach((bar, i) => {
      play(bar, [{ scale: '1 0' }, { scale: '1 1' }], { duration: 520, delay: Math.min(i * 18, 260) });
    });
  } else if (chart.matches('.donut')) {
    const mask = 'conic-gradient(#000 var(--drawn), transparent 0)';
    play(chart, [{ '--drawn': '0deg', maskImage: mask }, { '--drawn': '360deg', maskImage: mask }], { duration: 700 });
  } else if (chart.matches('.balance-line')) {
    // The line is uncovered from its first day to now, and the mark arrives with it.
    const [line, dot] = [chart.querySelector('svg'), chart.querySelector('.balance-line__dot')];
    play(line, [{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% 0 -20% 0)' }], { duration: 1000, delay: 120, easing: EASE_FAR });
    play(dot, [{ opacity: 0, scale: 0 }, { opacity: 1, scale: 1 }], { duration: 420, delay: 960 });
    play(dot, [{ boxShadow: '0 0 0 0 rgb(245 184 46 / 0.7)' }, { boxShadow: '0 0 0 18px rgb(245 184 46 / 0)' }], { duration: 1100, delay: 1200 });
  } else if (chart.matches('.account-line')) {
    play(chart.querySelector('svg'), [{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% 0 -20% 0)' }], { duration: 800, delay: 160, easing: EASE_FAR });
    play(chart.querySelector('i'), [{ opacity: 0, scale: 0 }, { opacity: 1, scale: 1 }], { duration: 380, delay: 860 });
  } else if (chart.matches('.due-days')) {
    // The marks drop onto their days, from today on.
    chart.querySelectorAll('.rec-day-col').forEach((day, i) => [...day.children].forEach((mark, up) => {
      play(mark, [{ opacity: 0, translate: '0 -28px', scale: 0.4 }, { opacity: 1, translate: '0 0', scale: 1 }], { duration: 480, delay: 140 + i * 26 + up * 70 });
    }));
  } else if (chart.matches('.cascade')) {
    [...chart.children].forEach((row, i) => play(row, [{ opacity: 0, translate: '0 10px' }, {}], { duration: 380, delay: Math.min(i, 8) * 45 }));
  } else if (chart.matches('.actcal-grid')) {
    // The marks of a month, or the small months of a year, come up from the first to the last.
    chart.querySelectorAll('.acdots:not(:empty), .mini__days').forEach((marks, i) => {
      play(marks, [{ opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1 }], { duration: 360, delay: 60 + i * 14, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' });
    });
  } else if (chart.matches('.cal-grid, .cal-month-grid')) {
    // The amounts come up from the first day to the last.
    chart.querySelectorAll('.cal-flow').forEach((flow, i) => {
      play(flow, [{ opacity: 0, translate: '0 6px', scale: 0.85 }, {}], { duration: 360, delay: Math.min(i * 22, 420) });
    });
  } else if (chart.matches('.month-days')) {
    // The days fill up to today, which arrives last.
    chart.querySelectorAll('.past, .today').forEach((day, i) => play(day, [{ opacity: 0, scale: '1 0.2' }, {}], { duration: 360, delay: i * 16 }));
  } else if (chart.matches('.budget-today')) {
    play(chart, [{ opacity: 0, scale: '1 0' }, {}], { duration: 320, delay: 420 });
  } else if (chart.matches('.ring')) {
    play(chart, [{ '--to': '0deg' }, {}], { duration: 800, delay: 80 });
  } else if (chart.matches('.bill-steps')) {
    chart.querySelectorAll('.paid').forEach((step, i) => play(step, [{ '--fill': 0 }, {}], { duration: 420, delay: 80 + i * 70 }));
  } else {
    for (const fill of chart.children) play(fill, [{ width: 0 }, {}], { duration: 620 });
  }
}

function drawWhenSeen(chart) {
  if (chart.closest('.report-doc') || !chart.getClientRects().length) return;
  if (inView(chart)) draw(chart);
  else whenSeen(chart, () => draw(chart));
}
/* Draws the charts in this part of the page, each when it comes into view. */
export function drawCharts(root) {
  if (calm()) return;
  root.querySelectorAll(CHARTS).forEach(drawWhenSeen);
}

// ---------- what waits below the edge of the screen ----------
let watcher = null;
const waiting = new WeakMap(); // element -> what to do when it comes into view
function inView(el) {
  const box = el.getBoundingClientRect();
  return box.height > 0 && box.top < innerHeight && box.bottom > 0;
}
function whenSeen(el, action) {
  watcher ??= new IntersectionObserver((changes) => {
    for (const { isIntersecting, target } of changes) {
      if (!isIntersecting) continue;
      watcher.unobserve(target);
      waiting.get(target)?.();
    }
  });
  waiting.set(el, action);
  watcher.observe(el);
}
/* Forgets what waits on the page that is being left. */
export function forgetUnseen() {
  watcher?.disconnect();
}
