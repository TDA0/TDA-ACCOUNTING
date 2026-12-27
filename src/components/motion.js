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

/* A page arrives from just below, its parts one after the other. */
export function enterPage(panel) {
  [...panel.children].slice(0, 6).forEach((part, i) => {
    play(part, [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { delay: i * 40 });
  });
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

/* Writes a figure, and lets it rise into place when it changed since it was last shown. */
const lastFigure = new WeakMap();
export function showFigure(el, html) {
  const before = lastFigure.get(el);
  lastFigure.set(el, html);
  el.innerHTML = html;
  if (before !== undefined && before !== html) play(el, [{ opacity: 0, translate: '0 0.35em' }, {}], { duration: 420 });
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

let seen = null; // charts below the edge of the screen wait until they are scrolled to
const inView = (el) => {
  const box = el.getBoundingClientRect();
  return box.height > 0 && box.top < innerHeight && box.bottom > 0;
};
function drawWhenSeen(chart) {
  if (chart.closest('.report-doc') || !chart.getClientRects().length) return;
  if (inView(chart)) { draw(chart); return; }
  seen ??= new IntersectionObserver((changes) => {
    for (const { isIntersecting, target } of changes) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      draw(target);
    }
  });
  seen.observe(chart);
}
/* Draws the charts in this part of the page, each when it comes into view. */
export function drawCharts(root) {
  if (calm()) return;
  root.querySelectorAll(CHARTS).forEach(drawWhenSeen);
}
/* Forgets charts of the page that is being left. */
export function forgetCharts() {
  seen?.disconnect();
}
