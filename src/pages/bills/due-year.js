// The whole year of bills: twelve small months, and what each bill comes to in that year.
import { billTotals } from '../../domain/bill-schedule.js';
import { icon } from '../../icons/icons.js';
import { MONTH_NAMES } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { CURRENCIES, fmtByCurrency } from '../../utils/format.js';
import { dueAmount, statusOf, STATUS_WORD } from './due-status.js';

const WHOLE_BELOW = 1e4; // USD that a small month has room to write in full

function monthHtml(year, month, items, today) {
  const name = `${year}-${String(month + 1).padStart(2, '0')}`;
  const before = (new Date(year, month, 1).getDay() + 6) % 7; // the week starts on Monday
  const days = Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => {
    const date = `${name}-${String(i + 1).padStart(2, '0')}`;
    const due = items.filter((item) => item.due === date);
    const className = [due.length && `is-${statusOf(due)}`, date === today && 'now'].filter(Boolean).join(' ');
    return `<i${className && ` class="${className}"`}${i ? '' : ` style="grid-column-start:${before + 1}"`}${due.length ? ' data-on' : ''}></i>`;
  }).join('');
  const totals = billTotals(items.map((item) => item.bill));
  const amounts = CURRENCIES.filter((c) => totals[c] > 0).map((c) => `<span dir="ltr">${dueAmount(totals[c], c, WHOLE_BELOW)}</span>`).join('');
  const status = items.length && statusOf(items);
  const label = `${MONTH_NAMES[month]} ${year} · ${!items.length ? 'Nothing is due' : `${items.length === 1 ? '1 bill' : `${items.length} bills`} · ${STATUS_WORD[status]}`}`;
  return `
    <button aria-label="${label}" class="mini${today.startsWith(name) ? ' current' : ''}${items.length ? '' : ' is-free'}" data-month="${month}" type="button">
      <span class="mini__name">${MONTH_NAMES[month]}${status === 'paid' ? icon('check') : ''}</span>
      <span aria-hidden="true" class="mini__days">${days}</span>
      <span class="mini__count">${amounts || '—'}</span>
    </button>`;
}
/* `months` holds the bills due in each of the twelve months. */
export const yearHtml = (year, months, today) => months.map((items, month) => monthHtml(year, month, items, today)).join('');

/* Every bill with how often it is due that year, how much of that is paid, and what it comes to. */
export function yearBillsHtml(year, items) {
  const rows = [...new Set(items.map((item) => item.bill))].map((bill) => {
    const own = items.filter((item) => item.bill === bill);
    const paid = own.filter((item) => item.status === 'paid').length;
    return `
      <li class="due-yearly">
        <strong translate="no">${escapeHtml(bill.name)}</strong>
        <b>${fmtByCurrency((Number(bill.amount) || 0) * own.length, bill.currency)}</b>
        <span>${paid} of ${own.length} paid</span>
        <span class="track" aria-hidden="true"><i class="fill" data-kind="in" style="width:${paid / own.length * 100}%"></i></span>
      </li>`;
  });
  return `<h3>Each bill in ${year}</h3><ul>${rows.join('')}</ul>`;
}
