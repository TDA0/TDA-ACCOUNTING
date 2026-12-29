// The calendar beside the bills: on which days they are due, a month or a whole year at once,
// and paying one from there.
import { play, scrollStyle } from '../../components/motion.js';
import { setupTurning } from '../../components/swipe.js';
import { payablePeriods } from '../../domain/bill-periods.js';
import { billsDueIn, billTotals, billYears } from '../../domain/bill-schedule.js';
import { icon } from '../../icons/icons.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $, CURRENCIES, fmtByCurrency, isoLocal, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { standingLabel } from './bill-row.js';
import { dueAmount, statusOf, STATUS_WORD } from './due-status.js';
import { yearBillsHtml, yearHtml } from './due-year.js';
import { openPayBill } from './pay-bill.js';

const WEEKDAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const shown = { view: 'month', year: 0, month: 0 };
let chosen = null; // the day that was pressed; without one it is the next day with something to pay
let items = [];    // the bills due in the month or year that is shown

const isYear = () => shown.view === 'year';
const itemsOn = (date) => items.filter(i => i.due === date);
const openDay = () => itemsOn(chosen).length ? chosen : (items.find(i => i.status === 'open' || i.status === 'overdue') ?? items[0])?.due;
const billCount = (n) => n === 1 ? '1 bill' : `${n} bills`;

function goToNow(){
  const now = new Date();
  Object.assign(shown, { year: now.getFullYear(), month: now.getMonth() });
  chosen = null;
}
/* Each visit starts at this month again. */
export function resetDueCalendar(){
  shown.view = 'month';
  goToNow();
}

// ---------- the month ----------
// Exact amounts show when the day is pressed; here cents only stay when they matter.
const cellAmount = (n, currency) => dueAmount(n, currency).replace(' LBP', '').replace(/(\d\d)\.\d\d$/, '$1');
function dayHtml(date, today){
  const due = itemsOn(date);
  const number = Number(date.slice(8));
  const now = date === today ? ' is-today' : '';
  if(!due.length) return `<span class="due-day${now}"><span class="due-day__number">${number}</span></span>`;
  const status = statusOf(due), totals = billTotals(due.map(i => i.bill));
  const label = `${MONTH_NAMES[shown.month]} ${number} · ${billCount(due.length)} · ${STATUS_WORD[status]}`;
  return `
    <button aria-label="${label}" aria-pressed="false" class="due-day due-day--${status}${now}" data-date="${date}" type="button">
      <span class="due-day__number">${number}</span>
      ${CURRENCIES.filter(c => totals[c] > 0).map(c => `<span class="due-day__amount" dir="ltr">${cellAmount(totals[c], c)}</span>`).join('')}
      ${status === 'paid' ? icon('check') : ''}
    </button>`;
}
function monthHtml(today){
  const { year, month } = shown;
  const blanks = (new Date(year, month, 1).getDay() + 6) % 7; // the week starts on Monday
  const days = new Date(year, month + 1, 0).getDate();
  return WEEKDAYS.map(w => `<span class="due-weekday">${w}</span>`).join('') + '<span></span>'.repeat(blanks)
    + Array.from({ length: days }, (_, i) => dayHtml(isoLocal(new Date(year, month, i + 1)), today)).join('');
}

// Later periods than these can't be paid yet.
const canBePaid = ({ bill, key, status }) => (status === 'open' || status === 'overdue') && payablePeriods(bill).some(p => p.key === key);
const billHtml = (item) => `
  <li class="due-bill is-${item.status}">
    <span aria-hidden="true" class="due-bill__mark">${icon(item.status === 'paid' ? 'check' : item.status === 'overdue' ? 'warning' : 'bills')}</span>
    <span class="due-bill__what">
      <strong translate="no">${escapeHtml(item.bill.name)}</strong>
      <span>${fmtByCurrency(item.bill.amount, item.bill.currency)}</span>
      <span class="due-bill__when">${item.status === 'open' || item.status === 'overdue' ? standingLabel(item) : STATUS_WORD[item.status]}</span>
    </span>
    ${canBePaid(item) ? `<button class="btn small primary due-pay" data-id="${escapeHtml(item.bill.id)}" data-period="${escapeHtml(item.key)}" type="button">Mark paid</button>` : ''}
  </li>`;

/* The first month after what is shown in which a bill is due. */
function nextMonthWithBills(today){
  const end = new Date(billYears(today).last, 11, 1);
  for(let at = new Date(shown.year, isYear() ? 12 : shown.month + 1, 1); at <= end; at = new Date(at.getFullYear(), at.getMonth() + 1, 1)){
    if(billsDueIn(at.getFullYear(), at.getMonth(), today).length) return at;
  }
  return null;
}
function nothingDueHtml(today){
  const next = nextMonthWithBills(today);
  return `<p class="due-none">${isYear() ? 'No bills are due this year.' : 'No bills are due this month.'}</p>` + (next
    ? `<button class="btn small quiet" data-to="${next.getFullYear()}-${next.getMonth()}" type="button">Next due: ${MONTH_NAMES[next.getMonth()]} ${next.getFullYear()}</button>` : '');
}
function showDay(date){
  $('due-grid').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.date === date));
  if(!date){ $('due-side').innerHTML = nothingDueHtml(todayISO()); return; }
  const name = new Date(date + 'T00:00:00').toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric'});
  $('due-side').innerHTML = `<h3>${name}</h3><ul>${itemsOn(date).map(billHtml).join('')}</ul>`;
}

// ---------- the band and what surrounds the days ----------
function showSums(){
  const of = (...statuses) => items.filter(i => statuses.includes(i.status));
  const left = billTotals(of('open', 'overdue').map(i => i.bill));
  const amounts = CURRENCIES.filter(c => left[c] > 0);
  const paid = of('paid').length, missed = of('missed').length;
  $('due-left').innerHTML = amounts.length
    ? `<span>Left to pay</span>${amounts.map(c => `<b>${fmtByCurrency(left[c], c)}</b>`).join('')}`
    : `<b>${!items.length ? 'Nothing is due' : missed === 1 ? 'Not marked paid' : missed ? `${missed} not marked paid` : 'Everything is paid'}</b>`;
  $('due-count').textContent = items.length ? `${paid} of ${items.length} paid` : '';
  $('due-bar').style.width = `${items.length ? paid / items.length * 100 : 0}%`;
  $('due-bar').parentElement.hidden = !items.length;
}
function showNotes(){
  $('due-legend').innerHTML = Object.keys(STATUS_WORD).filter(status => items.some(i => i.status === status))
    .map(status => `<li class="is-${status}">${STATUS_WORD[status]}</li>`).join('');
  const notes = [];
  if(!isYear() && items.some(i => i.bill.currency === 'LBP')) notes.push('Amounts with $ are USD, the others are LBP');
  if(state.bills.some(b => b.frequency === 'daily' || !b.dueDay)) notes.push('Daily bills and bills without a due day are not in this calendar.');
  $('due-note').innerHTML = notes.map(note => `<span>${note}</span>`).join('');
}
function showControls(today){
  const { year, month } = shown, { first, last } = billYears(today);
  $('due-title').textContent = isYear() ? String(year) : `${MONTH_NAMES[month]} ${year}`;
  $('due-prev').disabled = year <= first && (isYear() || month === 0);
  $('due-next').disabled = year >= last && (isYear() || month === 11);
  $('due-prev').setAttribute('aria-label', isYear() ? 'Previous year' : 'Previous month');
  $('due-next').setAttribute('aria-label', isYear() ? 'Next year' : 'Next month');
  $('due-now').textContent = isYear() ? 'This year' : 'This month';
  $('due-now').hidden = today.startsWith(isYear() ? String(year) : isoLocal(new Date(year, month, 1)).slice(0, 7));
  $('due-view').querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.dueView === shown.view);
    b.setAttribute('aria-pressed', String(b.dataset.dueView === shown.view));
  });
}

export function renderDueCalendar(){
  $('due-calendar').hidden = !state.bills.length;
  if(!shown.year) goToNow();
  const today = todayISO();
  const months = isYear() ? MONTH_NAMES.map((_, m) => billsDueIn(shown.year, m, today)) : [billsDueIn(shown.year, shown.month, today)];
  items = months.flat();
  showControls(today);
  showSums();
  showNotes();
  $('due-grid').className = isYear() ? 'due-year' : 'due-grid';
  $('due-grid').innerHTML = isYear() ? yearHtml(shown.year, months, today) : monthHtml(today);
  if(isYear()) $('due-side').innerHTML = items.length ? yearBillsHtml(shown.year, items) : nothingDueHtml(today);
  else showDay(openDay());
}

/* The year opens into a month from where it was pressed, and closes back. */
function changeView(change, from){
  const grid = $('due-grid'), around = grid.getBoundingClientRect(), box = from?.getBoundingClientRect();
  const transformOrigin = box ? `${box.left + box.width / 2 - around.left}px ${box.top + box.height / 2 - around.top}px` : 'center top';
  Object.assign(shown, change);
  chosen = null;
  renderDueCalendar();
  play(grid, [{ opacity: 0, scale: isYear() ? 1.05 : 0.86, transformOrigin }, { opacity: 1, scale: 1, transformOrigin }], { duration: 380 });
  play($('due-side'), [{ opacity: 0, translate: '0 10px' }, {}], { duration: 380, delay: 60 });
  // A month is shorter than the year it was opened from: its top may have left the screen.
  const card = $('due-calendar');
  if(card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: scrollStyle(), block: 'start' });
}

export function setupDueCalendar(){
  for(const [id, step] of [['due-prev', -1], ['due-next', 1]]) $(id).addEventListener('click', ()=>{
    const to = isYear() ? new Date(shown.year + step, shown.month, 1) : new Date(shown.year, shown.month + step, 1);
    Object.assign(shown, { year: to.getFullYear(), month: to.getMonth() });
    chosen = null;
    renderDueCalendar();
  });
  setupTurning($('due-grid'), $('due-prev'), $('due-next'));
  $('due-view').addEventListener('click', ({ target })=>{
    const view = target.closest('button')?.dataset.dueView;
    if(view && view !== shown.view) changeView({ view });
  });
  $('due-now').addEventListener('click', ()=>{
    goToNow();
    changeView({});
    $('due-next').focus({ preventScroll: true }); // the button that was pressed is gone
  });
  $('due-grid').addEventListener('click', ({ target })=>{
    const button = target.closest('button');
    if(!button) return;
    if(isYear()){
      changeView({ view: 'month', month: Number(button.dataset.month) }, button);
      $('due-view').querySelector('.on').focus({ preventScroll: true });
      return;
    }
    chosen = button.dataset.date;
    showDay(chosen);
    play($('due-side'), [{ opacity: 0, translate: '0 -6px' }, {}], { duration: 260 });
  });
  $('due-side').addEventListener('click', ({ target })=>{
    const pay = target.closest('.due-pay'), next = target.closest('[data-to]');
    if(pay) openPayBill(state.bills.find(b => b.id === pay.dataset.id), pay.dataset.period);
    if(!next) return;
    const [year, month] = next.dataset.to.split('-').map(Number);
    changeView({ year, month });
    $('due-next').focus({ preventScroll: true });
  });
}
