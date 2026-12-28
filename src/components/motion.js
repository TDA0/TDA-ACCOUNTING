// Movement the pages share. It runs once, when something changes, and never on a
// device that asks for less motion. Nothing here decides what a page shows: without
// it, every page looks the same and only appears at once.
// The A4 report never moves, because its PDF is made from a picture of the page.

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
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
const rise = (el, delay = 0) => play(el, [{ opacity: 0, translate: '0 20px' }, { opacity: 1, translate: '0 0' }], { delay, duration: 420 });

/* A page arrives from just below, one card after the other. Cards further down
   rise when they are scrolled to. */
export function enterPage(panel) {
  if (calm()) return;
  let i = 0;
  for (const part of partsOf(panel)) {
    if (inView(part)) rise(part, Math.min(i++, 6) * 45);
    else whenSeen(part, () => {
      // Only at the bottom edge: a card the eye is already on must not blink.
      if (part.getBoundingClientRect().top > innerHeight * 0.7) rise(part);
    });
  }
}

/* The next month, or any page of a calendar, comes in from its side: 1 right, -1 left. */
export function slideIn(el, side) {
  play(el, [{ opacity: 0, translate: `${side * 36}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 300 });
}

/* Folds a deleted row away. Resolves when the list can be drawn without it. */
export function foldAway(row) {
  if (!row?.getClientRects().length) return Promise.resolve();
  const folding = play(row, [
    { height: `${row.offsetHeight}px`, opacity: 1, overflow: 'hidden' },
    { height: 0, minHeight: 0, paddingBlock: 0, opacity: 0, overflow: 'hidden' },
  ], { duration: 220, fill: 'both' });
  // The timer covers a tab that goes to the background, where animations stop.
  return folding ? Promise.race([folding.finished, new Promise((done) => { setTimeout(done, 300); })]) : Promise.resolve();
}

// ---------- charts ----------
const CHARTS = '.chart-body, .donut, .track, .budget-track, .vs-track';

function draw(chart) {
  if (chart.matches('.chart-body')) {
    chart.querySelectorAll('.bar:not(.none)').forEach((bar, i) => {
      play(bar, [{ scale: '1 0' }, { scale: '1 1' }], { duration: 520, delay: Math.min(i * 18, 260) });
    });
  } else if (chart.matches('.donut')) {
    const mask = 'conic-gradient(#000 var(--drawn), transparent 0)';
    play(chart, [{ '--drawn': '0deg', maskImage: mask }, { '--drawn': '360deg', maskImage: mask }], { duration: 700 });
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
