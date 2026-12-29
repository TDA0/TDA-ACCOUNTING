// What the site shows while something loads: a gold coin that turns between the
// logo, the dollar and the pound. How it looks and moves is in
// styles/components/loading.css. Small coins need no code of their own:
//   aria-busy="true"   on a button puts one in front of its words
//   data-tone="busy"   on a line of text does the same
import { $ } from '../utils/format.js';
import { calm, play } from './motion.js';

const TOSS = '<span class="toss" aria-hidden="true"><span class="coin"></span><span class="toss__line"></span></span>';

/* The large coin, for a part of the page that has nothing to show yet. */
export const loadingHtml = (words = 'Loading…') => `<div class="loading-block" role="status">${TOSS}<p>${words}</p></div>`;

const QUICK = 120; // ms. A wait shorter than this shows nothing, or the button would only flicker.

/* Marks a button as working, with other words if given, and stops further presses.
   Returns the function that puts the button back as it was. */
export function waitOn(button, words){
  if(!button) return () => {};
  const label = [...button.childNodes];
  const focused = document.activeElement === button; // a disabled button loses it
  button.disabled = true;
  let changed = false;
  const slow = setTimeout(() => {
    changed = true;
    resize(button, () => {
      button.setAttribute('aria-busy', 'true');
      if(words) button.textContent = words;
    });
  }, QUICK);
  let waiting = true;
  return () => {
    if(!waiting) return;
    waiting = false;
    clearTimeout(slow);
    button.disabled = false;
    if(changed) resize(button, () => {
      button.removeAttribute('aria-busy');
      if(words) button.replaceChildren(...label);
    });
    if(focused && document.activeElement === document.body) button.focus({ preventScroll: true });
  };
}
/* Other words make a button wider or narrower: it goes there instead of jumping. */
function resize(button, change){
  const before = button.offsetWidth;
  change();
  const after = button.offsetWidth;
  if(before && Math.abs(after - before) > 1) play(button, [{ width: `${before}px`, overflow: 'clip' }, { width: `${after}px`, overflow: 'clip' }], { duration: 220 });
}

/* The screen shown while the account's data loads. A script in index.html opens it
   before the first paint when someone is already signed in.
   'later': usually it is not needed, so it waits a moment. 'now': it takes the place of the screen before it. */
export const COVERED_AFTER = 300; // ms until the coin's screen surely hides what was there
const root = document.documentElement;
let openedAt = 0;
export function startOpening(how = 'later'){
  if(!root.dataset.opening) openedAt = performance.now();
  root.dataset.opening ??= how;
}
export function showProgress(done, total){
  $('opening').style.setProperty('--done', done / total);
}
/* Animations stop in a tab that goes to the background: then the timer ends the wait. */
const ended = (move, longest) => Promise.race([move.finished.catch(() => {}), new Promise((end) => { setTimeout(end, longest); })]);
function closeOpening(move){
  delete root.dataset.opening;
  move?.cancel();
  showProgress(0, 1);
}

/* Waits until the coin hides what was there. A busy phone may start it late, so the clock alone does not tell. */
async function covered(){
  const latest = openedAt + 1500;
  while(root.dataset.opening === 'now' && performance.now() < latest && Number(getComputedStyle($('opening')).opacity) < 1) await new Promise((next) => { setTimeout(next, 30); });
}

/* Uncovers the page through a circle that grows from the coin. */
export async function finishOpening(){
  const screen = $('opening');
  if(!root.dataset.opening) return;
  // It is still covering what was there.
  if(root.dataset.opening === 'now' && !calm()) await new Promise((next) => { setTimeout(next, openedAt + COVERED_AFTER - performance.now()); });
  await covered();
  const opacity = Number(getComputedStyle(screen).opacity);
  // Loaded before the coin was ever seen: nothing to uncover.
  const reveal = opacity < 0.1 ? null : play(screen, [{ '--hole': '0px', opacity }, { '--hole': '150vmax', opacity }], { duration: 650, easing: 'cubic-bezier(0.6, 0, 0.3, 1)', fill: 'both' });
  if(reveal){
    root.dataset.opening = 'done'; // the page below can be used already
    await ended(reveal, 900);
  }
  closeOpening(reveal);
}
/* The coin gives way to a screen that stands ready below it and covers the page, such as the one for the PIN. */
export async function fadeOpening(){
  if(!root.dataset.opening) return;
  const fade = play($('opening'), [{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'both' });
  if(fade) await ended(fade, 400);
  closeOpening(fade);
}

/* Call before a screen is hidden: it stays in sight, in the place where it was, until the
   coin has covered it. When the coin may not come at all (fades), it makes way by itself. */
export function leaveScreen(screen, { fades = false } = {}){
  if(root.dataset.opening || !screen.getClientRects().length) return;
  const { top } = screen.getBoundingClientRect();
  const move = play(screen, fades ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1 }, { opacity: 1 }], { duration: COVERED_AFTER, fill: 'both' });
  if(!move) return;
  screen.style.top = `${top}px`;
  screen.classList.add('is-leaving');
  ended(move, 400).then(covered).then(() => {
    screen.classList.remove('is-leaving');
    screen.style.top = '';
    move.cancel();
  });
}
