// The month beside the bills: on which days they are due, and paying one from there.
import { setupTurning } from '../../components/swipe.js';
import { play } from '../../components/motion.js';
import { billsDueIn, billTotals } from '../../domain/bill-schedule.js';
import { icon } from '../../icons/icons.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $, CURRENCIES, fmtByCurrency, isoLocal, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { openPayBill } from './pay-bill.js';

const WEEKDAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const MONTHS_AHEAD = 11; // as far as a monthly bill can be paid ahead
const STATUS_WORD = { paid: 'Paid', open: 'Unpaid', overdue: 'Overdue' };
let ahead = 0;     // how many months from now is shown
let chosen = null; // the day that was pressed; without one it is the next day with something to pay
let items = [];

const shownMonth = () => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth() + ahead, 1); };
const itemsOn = (date) => items.filter(i => i.due === date);
// A day counts as paid once all of its bills are.
const statusOf = (list) => ['overdue', 'open'].find(status => list.some(i => i.status === status)) ?? 'paid';
const openDay = () => itemsOn(chosen).length ? chosen : (items.find(i => i.status !== 'paid') ?? items[0])?.due;

/* Each visit starts at this month again. */
export function resetDueCalendar(){
  ahead = 0;
  chosen = null;
}

function dayHtml(date, today){
  const due = itemsOn(date);
  const number = Number(date.slice(8));
  const now = date === today ? ' is-today' : '';
  if(!due.length) return `<span class="due-day${now}">${number}</span>`;
  const status = statusOf(due);
  const label = `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${number} · ${due.length === 1 ? '1 bill' : `${due.length} bills`} · ${STATUS_WORD[status]}`;
  return `<button aria-label="${label}" aria-pressed="false" class="due-day due-day--${status}${now}" data-date="${date}" type="button">${status === 'paid' ? icon('check') : ''}<span>${number}</span></button>`;
}
function showDay(date){
  $('due-grid').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.date === date));
  const box = $('due-day-bills');
  if(!date){ box.innerHTML = '<p class="due-none">No bills are due this month.</p>'; return; }
  const name = new Date(date + 'T00:00:00').toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric'});
  box.innerHTML = `<h3>${name}</h3><ul>${itemsOn(date).map(({ bill, key, status }) => `
    <li class="due-bill">
      <span class="due-bill__what"><strong translate="no">${escapeHtml(bill.name)}</strong><span>${fmtByCurrency(bill.amount, bill.currency)}</span></span>
      ${status === 'paid' ? '<span class="lr-tag income">Paid</span>'
    : `<button class="btn small quiet due-pay" data-id="${escapeHtml(bill.id)}" data-period="${escapeHtml(key)}" type="button">Mark paid</button>`}
    </li>`).join('')}</ul>`;
}

export function renderDueCalendar(){
  $('due-calendar').hidden = !state.bills.length;
  const first = shownMonth(), y = first.getFullYear(), m = first.getMonth(), today = todayISO();
  items = billsDueIn(y, m, today);
  $('due-title').textContent = `${MONTH_NAMES[m]} ${y}`;
  $('due-prev').disabled = ahead === 0;
  $('due-next').disabled = ahead === MONTHS_AHEAD;

  const blanks = (first.getDay() + 6) % 7; // the week starts on Monday
  const days = new Date(y, m + 1, 0).getDate();
  $('due-grid').innerHTML = WEEKDAYS.map(w => `<span class="due-weekday">${w}</span>`).join('') + '<span></span>'.repeat(blanks)
    + Array.from({ length: days }, (_, i) => dayHtml(isoLocal(new Date(y, m, i + 1)), today)).join('');

  const left = billTotals(items.filter(i => i.status !== 'paid').map(i => i.bill));
  const amounts = CURRENCIES.filter(c => left[c] > 0).map(c => fmtByCurrency(left[c], c));
  $('due-left').textContent = amounts.length ? `Left to pay on these days: ${amounts.join(' + ')}` : items.length ? 'Everything is paid' : '';
  showDay(openDay());
}

export function setupDueCalendar(){
  for(const [id, step] of [['due-prev', -1], ['due-next', 1]]) $(id).addEventListener('click', ()=>{
    ahead += step;
    chosen = null;
    renderDueCalendar();
  });
  setupTurning($('due-grid'), $('due-prev'), $('due-next'));
  $('due-grid').addEventListener('click', (event)=>{
    const day = event.target.closest('button');
    if(!day) return;
    chosen = day.dataset.date;
    showDay(chosen);
    play($('due-day-bills'), [{ opacity: 0, translate: '0 -6px' }, {}], { duration: 260 });
  });
  $('due-day-bills').addEventListener('click', (event)=>{
    const button = event.target.closest('.due-pay');
    if(button) openPayBill(state.bills.find(b => b.id === button.dataset.id), button.dataset.period);
  });
}
