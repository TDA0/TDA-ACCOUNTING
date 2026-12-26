// The bills card on the Overview page.
import { billDueLabel, billPeriodKey, billPeriodLabel, billsActiveAsOf } from '../../domain/bill-periods.js';
import { toggleBillPaid } from '../bills/bills.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtByCurrency, todayISO } from '../../utils/format.js';

// Compact, actionable bills summary shown on the Overview dashboard —
// every active bill with the paid/unpaid status of its *current* period
// (today/this month/this year, depending on its frequency), with a
// one-tap toggle right there so a bill can be settled without leaving
// the dashboard.
export function renderOverviewBills(){
  const wrap = $('ov-bills-list');
  if(!wrap) return;
  const list = billsActiveAsOf(todayISO());
  if(list.length === 0){
    wrap.innerHTML = '<div class="budget-empty">No bills yet. Add one on the Bills page.</div>';
    return;
  }
  wrap.innerHTML = list.map(b=>{
    const key = billPeriodKey(b);
    const paid = !!(b.paidPeriods && b.paidPeriods[key]);
    const amtHtml = fmtByCurrency(b.amount, b.currency);
    return `
      <div class="budget-item" data-billid="${escapeHtml(b.id)}">
        <div class="budget-item-head">
          <span class="budget-item-name" translate="no">${escapeHtml(b.name)}</span>
          <span class="lr-tag ${paid ? 'income' : 'expense'}">${paid ? 'paid' : 'unpaid'} (${billPeriodLabel(b)})</span>
        </div>
        <div class="budget-item-foot">
          <span>${amtHtml} · ${billDueLabel(b)}</span>
          <button class="btn small ${paid?'quiet':'primary'} ov-bill-toggle-btn" data-id="${escapeHtml(b.id)}">${paid ? 'Mark unpaid' : 'Mark paid'}</button>
        </div>
      </div>
    `;
  }).join('');
  wrap.querySelectorAll('.ov-bill-toggle-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> toggleBillPaid(btn.dataset.id));
  });
}
