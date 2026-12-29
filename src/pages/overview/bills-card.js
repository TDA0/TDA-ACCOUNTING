// The bills card on the Overview page.
import { billDueLabel } from '../../domain/bill-periods.js';
import { billSchedule } from '../../domain/bill-schedule.js';
import { standingLabel } from '../bills/bill-row.js';
import { toggleBillPaid } from '../bills/bills.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { icon } from '../../icons/icons.js';
import { showFirst } from '../../components/show-all.js';
import { emptyCardHtml } from './card-empty.js';
import { $, fmtByCurrency } from '../../utils/format.js';

// Compact, actionable bills summary shown on the Overview dashboard —
// every bill that has started, in the order and with the words of the Bills
// page: the ones to pay first, soonest due on top, then the paid ones. With a
// one-tap toggle right there so a bill can be settled without leaving
// the dashboard.
export function renderOverviewBills(){
  const wrap = $('ov-bills-list');
  if(!wrap) return;
  const list = billSchedule().filter(item => item.status !== 'waiting');
  const isPaid = (item) => item.status === 'paid';
  const paidCount = list.filter(isPaid).length;
  $('ov-bills-sub').textContent = !list.length ? 'Know what is due, and what is paid'
    : paidCount === list.length ? 'Everything is paid' : `${paidCount} of ${list.length} paid`;
  if(list.length === 0){
    wrap.innerHTML = emptyCardHtml({ icon: 'bills', title: 'No bills yet', text: 'Add rent, internet or any bill, and see here when it is due.', button: 'Add a bill', goto: 'bills' });
    return;
  }
  // One piece of the bar for every bill, filled when it is paid.
  const steps = `<div aria-hidden="true" class="bill-steps">${list.map(item => `<i${isPaid(item) ? ' class="paid"' : ''}></i>`).join('')}</div>`;
  wrap.innerHTML = steps + list.map(item => {
    const b = item.bill, paid = isPaid(item);
    const amtHtml = fmtByCurrency(b.amount, b.currency);
    return `
      <div class="ov-bill${paid ? ' is-paid' : ''}" data-billid="${escapeHtml(b.id)}">
        <span class="ov-bill__icon">${icon(paid ? 'check' : 'bills')}</span>
        <div class="ov-bill__main">
          <strong translate="no">${escapeHtml(b.name)}</strong>
          <span class="ov-bill__amount">${amtHtml}</span>
          <span class="ov-bill__due">${billDueLabel(b)}</span>
        </div>
        <div class="ov-bill__foot">
          <span class="lr-tag ${paid ? 'income' : 'expense'}">${standingLabel(item)}</span>
          <button class="btn small ${paid?'quiet':'primary'} ov-bill-toggle-btn" data-id="${escapeHtml(b.id)}">${paid ? 'Mark unpaid' : 'Mark paid'}</button>
        </div>
      </div>
    `;
  }).join('');
  showFirst(wrap, [...wrap.querySelectorAll('.ov-bill')], 4);
  wrap.querySelectorAll('.ov-bill-toggle-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> toggleBillPaid(btn.dataset.id));
  });
}
