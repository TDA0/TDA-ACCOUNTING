// A card that gets other content, such as more fields, a longer list or a warning, grows or
// shrinks to its new height, so what is below it moves instead of jumping. No page has to ask for it.
import { calm, EASE_FAR, play } from './motion.js';

const CARDS = '.panel :is(.card, .balance, .cat-summary, .rate-band, .profile-hero, .rep-hero, .ticket, #cat-lists), .modal-box, .auth-card';
const MARKS = ['::before', '::after']; // they slide over a card without changing its height
const LEAST = 10; // px. Less than this is not seen as a jump.
const MOVES = ['height', 'marginBlockEnd'];

/* Something in the card already opens, closes or turns, and the card follows it step by step. */
const isLed = (card) => card.getAnimations({ subtree: true }).some((move) =>
  move.playState === 'running' && !MARKS.includes(move.effect.pseudoElement) && move.effect.getKeyframes().some((frame) => MOVES.some((name) => name in frame)));

export function setupSteadyCards() {
  const sizes = new WeakMap(); // card -> its last { width, height }
  // Told after the layout and before the paint, so the new height is never shown first.
  const watcher = new ResizeObserver((changes) => {
    for (const { target: card, borderBoxSize: [{ inlineSize: width, blockSize: height }] } of changes) {
      const before = sizes.get(card);
      sizes.set(card, { width, height });
      // Hidden until now, or the screen was turned: it is simply there.
      if (!before?.height || !height || before.width !== width || calm()) continue;
      const change = Math.abs(height - before.height);
      // Further than the screen is high nobody can follow, and a scrolled window would lose its place.
      if (change < LEAST || change > innerHeight * 1.5 || card.scrollTop > 0 || isLed(card)) continue;
      const box = card.getBoundingClientRect();
      if (box.top > innerHeight || Math.max(box.bottom, box.top + before.height) < 0) continue;
      sizes.set(card, { width, height: before.height });
      const held = { overflow: 'hidden', alignContent: 'start' }; // its rows do not spread over the height that is still left
      play(card, [{ height: `${before.height}px`, ...held }, { height: `${height}px`, ...held }], { duration: 300, easing: EASE_FAR });
    }
  });
  document.querySelectorAll(CARDS).forEach((card) => {
    if (!card.querySelector('.report-doc')) watcher.observe(card, { box: 'border-box' });
  });
}
