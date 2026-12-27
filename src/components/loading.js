// What the site shows while something loads: a gold coin that turns between the
// logo, the dollar and the pound. How it looks and moves is in
// styles/components/loading.css. Small coins need no code of their own:
//   aria-busy="true"   on a button puts one in front of its words
//   data-tone="busy"   on a line of text does the same
import { $ } from '../utils/format.js';
import { play } from './motion.js';

const TOSS = '<span class="toss" aria-hidden="true"><span class="coin"></span><span class="toss__line"></span></span>';

/* The large coin, for a part of the page that has nothing to show yet. */
export const loadingHtml = (words = 'Loading…') => `<div class="loading-block" role="status">${TOSS}<p>${words}</p></div>`;

/* Marks a button as working, with other words if given, and stops further presses.
   Returns the function that puts the button back as it was. */
export function waitOn(button, words){
  if(!button) return () => {};
  const label = [...button.childNodes];
  const focused = document.activeElement === button; // a disabled button loses it
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  if(words) button.textContent = words;
  let waiting = true;
  return () => {
    if(!waiting) return;
    waiting = false;
    button.disabled = false;
    button.removeAttribute('aria-busy');
    if(words) button.replaceChildren(...label);
    if(focused && document.activeElement === document.body) button.focus({ preventScroll: true });
  };
}

/* The screen shown while the account's data loads. A script in index.html opens it
   before the first paint when someone is already signed in. */
const root = document.documentElement;
export function startOpening(){
  root.dataset.opening ??= 'later';
}
export function showProgress(done, total){
  $('opening').style.setProperty('--done', done / total);
}
/* Uncovers the page through a circle that grows from the coin. */
export async function finishOpening(){
  const screen = $('opening');
  if(!root.dataset.opening) return;
  const opacity = Number(getComputedStyle(screen).opacity);
  // Loaded before the coin was ever seen: nothing to uncover.
  const reveal = opacity < 0.1 ? null : play(screen, [{ '--hole': '0px', opacity }, { '--hole': '150vmax', opacity }], { duration: 650, easing: 'cubic-bezier(0.6, 0, 0.3, 1)', fill: 'both' });
  if(reveal){
    root.dataset.opening = 'done'; // the page below can be used already
    // The timer covers a tab that goes to the background, where animations stop.
    await Promise.race([reveal.finished, new Promise((ended) => { setTimeout(ended, 900); })]);
  }
  delete root.dataset.opening;
  reveal?.cancel();
  showProgress(0, 1);
}
