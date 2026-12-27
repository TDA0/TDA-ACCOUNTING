import { $ } from '../../utils/format.js';
import { QUOTES } from './quotes.js';

/* One quote for each date on the user's device, the same all day and on every
   device. They come round again when the list ends. */
export function quoteOn(date){
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  return QUOTES[day % QUOTES.length];
}
export function renderDailyQuote(now){
  const [text, source] = quoteOn(now);
  if($('ov-quote').dataset.day === text) return; // already showing, maybe translated
  $('ov-quote').dataset.day = text;
  $('ov-quote').textContent = text;
  $('ov-quote-source').textContent = source;
}
