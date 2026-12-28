// Figures that count up to their new amount, such as the balance on Overview.
import { play } from './motion.js';

const AMOUNT = /(-?)(\$?)(\d[\d,]*)(\.\d\d)?/g;
const amounts = (html) => [...html.matchAll(AMOUNT)].map(([, sign, , whole, cents = '']) =>
  Number(sign + whole.replaceAll(',', '') + cents));

/* The same words, with every amount part of the way from its old value to its new one. */
function partWay(html, from, to, done) {
  let i = 0;
  return html.replace(AMOUNT, (_, sign, dollar, whole, cents) => {
    const now = from[i] + (to[i] - from[i]) * done;
    i += 1;
    const digits = cents ? 2 : 0;
    const text = Math.abs(now).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return (now < 0 && /[1-9]/.test(text) ? '-' : '') + dollar + text;
  });
}

const shown = new WeakMap(); // element -> { html, now, counting }

/* Writes a figure. It counts from zero the first time, and from the old amount
   when it changes. The exact words given are always what it ends with. */
export function showFigure(el, html) {
  // Out of sight it is only written. It counts from what was last seen when its page opens.
  if (!el.getClientRects().length) { el.innerHTML = html; return; }
  const last = shown.get(el);
  if (last?.html === html) {
    if (!last.counting) el.innerHTML = html;
    return;
  }
  last?.counting?.cancel();
  const to = amounts(html);
  const from = last?.now.length === to.length ? last.now : to.map(() => 0);
  const figure = { html, now: to, counting: null };
  shown.set(el, figure);
  el.innerHTML = html;
  if (from.every((n, i) => n === to[i])) return;

  // An animation that shows nothing itself: it keeps the time, and tells when movement is off.
  figure.counting = play(el, [{ opacity: 1 }, { opacity: 1 }], { duration: 750 });
  if (!figure.counting) return;
  const step = () => {
    if (shown.get(el) !== figure) return;
    const done = figure.counting.playState === 'running' ? figure.counting.effect.getComputedTiming().progress ?? 1 : 1;
    if (done >= 1) {
      figure.counting = null;
      figure.now = to;
      el.innerHTML = html;
      return;
    }
    figure.now = to.map((n, i) => from[i] + (n - from[i]) * done);
    el.innerHTML = partWay(html, from, to, done);
    requestAnimationFrame(step);
  };
  step();
}
