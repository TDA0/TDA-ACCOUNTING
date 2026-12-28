// The menu behind the three dots of an account in the list.
import { $ } from '../../utils/format.js';

const itemsOf = (menu) => [...menu.querySelectorAll('button')];

export function closeRowMenus(){
  document.querySelectorAll('.adm-menu:not([hidden])').forEach((menu) => {
    menu.hidden = true;
    menu.previousElementSibling.setAttribute('aria-expanded', 'false');
  });
}

/* Opens the menu of this button, or closes it when it is the one that is open. */
export function toggleRowMenu(button){
  const menu = button.nextElementSibling, open = menu.hidden;
  closeRowMenus();
  if(!open) return;
  menu.classList.remove('is-up');
  menu.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  // Where the screen ends, or the phone's bar begins, it opens upwards.
  const bar = document.querySelector('.bottom-bar').getBoundingClientRect();
  const end = bar.height && bar.top < innerHeight ? bar.top : innerHeight;
  menu.classList.toggle('is-up', button.getBoundingClientRect().bottom + menu.offsetHeight + 12 > end);
  itemsOf(menu)[0].focus({ preventScroll: true });
}

export function setupRowMenus(){
  document.addEventListener('click', (ev) => { if(!ev.target.closest('.adm-menu-wrap')) closeRowMenus(); });
  $('admin-users-list').addEventListener('keydown', (ev) => {
    const menu = ev.target.closest('.adm-menu');
    if(!menu) return;
    if(ev.key === 'Escape' || ev.key === 'Tab'){
      menu.previousElementSibling.focus({ preventScroll: true });
      closeRowMenus();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if(!step) return;
    ev.preventDefault();
    const items = itemsOf(menu);
    items.at((items.indexOf(ev.target) + step) % items.length).focus();
  });
}
