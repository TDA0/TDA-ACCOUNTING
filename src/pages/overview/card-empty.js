// What a card on the Overview page says while it has nothing to list.
import { icon } from '../../icons/icons.js';

/* goto and button lead to the page where something can be added. Without goto the page gives the button its own action. good: nothing is missing, all is well. */
export const emptyCardHtml = ({ icon: name, title, text, button, goto, good }) => `
  <div class="ov-empty${good ? ' ov-empty--good' : ''}">
    <span class="ov-empty__icon">${icon(name)}</span>
    <div class="ov-empty__words"><strong>${title}</strong><p>${text}</p></div>
    ${button ? `<button class="btn small quiet" ${goto ? `data-goto="${goto}" ` : ''}type="button">${button}</button>` : ''}
  </div>`;
