// The green card at the top of the Bills page: what is left to pay, what is paid and what comes next.
import { showFigure } from '../../components/counting.js';
import { billTotals } from '../../domain/bill-schedule.js';
import { $, CURRENCIES, fmtByCurrency } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { standingLabel } from './bill-row.js';

const billsOf = (items) => items.map(item => item.bill);
const amountsHtml = (totals, currencies) => currencies.map(c => `<span>${fmtByCurrency(totals[c], c)}</span>`).join('');

/* `items` are the bills that have started, from billSchedule. */
export function renderBillsSummary(items){
  $('bills-summary').hidden = !items.length;
  if(!items.length) return;
  const paid = items.filter(i => i.status === 'paid'), unpaid = items.filter(i => i.status !== 'paid');
  const overdue = unpaid.filter(i => i.status === 'overdue');
  const left = billTotals(billsOf(unpaid));
  const used = CURRENCIES.filter(c => items.some(i => (i.bill.currency === 'LBP' ? 'LBP' : 'USD') === c));

  // The large figure is in the currency that still has something to pay, dollars first.
  const main = used.find(c => left[c] > 0) ?? used[0];
  CURRENCIES.forEach(c => {
    const el = $('bills-left-' + c.toLowerCase());
    el.hidden = !used.includes(c);
    el.className = c === main ? 'hval' : 'hsub hsub--second';
    showFigure(el, fmtByCurrency(left[c], c));
  });

  $('bills-ring').style.setProperty('--to', `${paid.length / items.length * 360}deg`);
  $('bills-ring').parentElement.classList.toggle('is-full', !unpaid.length);
  $('bills-ring-share').textContent = `${Math.round(paid.length / items.length * 100)}%`;
  $('bills-paid-count').textContent = unpaid.length ? `${paid.length} of ${items.length} paid` : 'Everything is paid';
  $('bill-month-label').textContent = 'as of ' + new Date().toLocaleDateString('en-US', {month:'long', day:'numeric', year:'numeric'});

  $('bills-paid').innerHTML = amountsHtml(billTotals(billsOf(paid)), used);
  const late = billTotals(billsOf(overdue));
  $('bills-overdue').innerHTML = overdue.length ? amountsHtml(late, used.filter(c => late[c] > 0)) : '<span>Nothing overdue</span>';
  $('bills-overdue').classList.toggle('is-late', !!overdue.length);
  const next = unpaid.find(i => i.days !== null && i.days >= 0);
  $('bills-next').innerHTML = next
    ? `<span translate="no">${escapeHtml(next.bill.name)}</span><span class="bills-next__when">${standingLabel(next)}</span>`
    : '<span>Nothing else is due</span>';
}
