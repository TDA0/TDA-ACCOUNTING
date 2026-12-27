import { $ } from '../utils/format.js';
import { scrollStyle } from './motion.js';

/* A button that shows and hides the card below it. */
export function setupDisclosure(buttonId, cardId){
  $(buttonId).addEventListener('click', ()=>{
    const card = $(cardId);
    const show = card.style.display === 'none';
    card.style.display = show ? '' : 'none';
    $(buttonId).setAttribute('aria-expanded', show ? 'true' : 'false');
    if(show) card.scrollIntoView({behavior:scrollStyle(), block:'nearest'});
  });
}
