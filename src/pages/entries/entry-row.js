// One entry in the list, and the part that opens below it with its details and buttons.
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { accountNameOf } from '../../domain/balances.js';
import { fmtConverted } from '../../domain/entry-amounts.js';
import { entryRate } from '../../domain/exchange-rate.js';
import { feeOf } from '../../domain/transfer-fee.js';
import { dayName } from '../../utils/day-name.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { fmtByCurrency } from '../../utils/format.js';

const KIND = { expense: 'out', transfer: 'move' };
const SIGN = { out: '-', in: '+', move: '' };

// Transfers don't have a spending/income category — instead show which account
// moved to which. A side without a linked account shows its currency, because
// accounts are optional on a transfer.
function transferSide(id, currency){
  const account = state.accounts.find(a => a.id === id);
  return escapeHtml(account ? account.name : (currency || 'No account'));
}
const titleHtml = (e) => e.type === 'transfer'
  ? `${transferSide(e.accountId, e.currency)} → ${transferSide(e.toAccountId, e.toCurrency || e.currency)}`
  : escapeHtml(e.category);

function amountHtml(e, kind){
  const amount = SIGN[kind] + fmtByCurrency(e.amount, e.currency);
  return e.type === 'transfer' && e.toCurrency && e.toCurrency !== e.currency
    ? `<span>${amount}</span> <span>→ ${fmtByCurrency(e.toAmount, e.toCurrency)}</span>`
    : amount;
}

const fact = (label, value, more = '') => `<div><dt>${label}</dt> <dd${more}>${value}</dd></div>`;

/* The details of an entry with its buttons. */
export function detailsHtml(e){
  const id = escapeHtml(e.id);
  const day = new Date(e.date + 'T00:00:00');
  const date = isNaN(day) ? e.date : day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  // The rate is the one stored on this entry, so it never changes with today's rate.
  const facts = e.type === 'transfer'
    ? fact('From', escapeHtml(accountNameOf(e.accountId)), ' data-saved') + fact('To', escapeHtml(accountNameOf(e.toAccountId)), ' data-saved')
    : fact('Account', escapeHtml(accountNameOf(e.accountId)), ' data-saved') + fact('Exchange rate', `${entryRate(e).toLocaleString('en-US')} LBP/$`);
  return `<div class="entry__more">
    <dl class="entry__facts">${fact('Date', escapeHtml(date))}${facts}</dl>
    <div class="entry__buttons">
      <button class="btn quiet small edit-btn" data-id="${id}" type="button">${icon('edit')}Edit</button>
      <button class="btn danger-quiet small del-btn" data-id="${id}" type="button">${icon('delete')}<span>Delete</span></button>
    </div>
  </div>`;
}

/* withDay: the list is not in date order, so each entry says its own day. */
export function rowHtml(e, { withDay, now }){
  const id = escapeHtml(e.id);
  const kind = KIND[e.type] || 'in';
  const open = e.id === state.expandedEntryId;
  const fee = e.type === 'transfer' && feeOf(e);
  const sub = [
    `<span class="entry__kind">${escapeHtml(e.type)}</span>`,
    withDay && `<span>${escapeHtml(dayName(e.date, now))}</span>`,
    e.type !== 'transfer' && e.accountId && `<span data-saved>${escapeHtml(accountNameOf(e.accountId))}</span>`,
    fee && `<span>Fee ${fmtByCurrency(fee.amount, fee.currency)}</span>`,
  ].filter(Boolean).join(' · ');
  return `<div class="ledger-row entry entry--${kind}${open ? ' is-open' : ''}" data-id="${id}">
    <span class="entry__icon">${icon(kind)}</span>
    <div class="entry__body">
      <div class="entry__line">
        <div class="t" data-saved>${titleHtml(e)}</div>
        <div class="lr-amt ${escapeHtml(e.type)}">${amountHtml(e, kind)}</div>
      </div>
      <div class="entry__line">
        <div class="entry__sub">${sub}</div>
        ${e.type === 'transfer' ? '' : `<div class="entry__approx">≈ ${fmtConverted(e)}</div>`}
      </div>
      ${e.note ? `<div class="n" translate="no">${escapeHtml(e.note)}</div>` : ''}
    </div>
    <div class="entry__keys">
      ${e.receipt ? `<button aria-label="View receipt" class="btn icon view-receipt-btn" data-id="${id}" title="View receipt" type="button">${icon('bills')}</button>` : ''}
      <button aria-expanded="${open}" aria-label="Details, edit or delete" class="btn icon toggle-actions-btn" data-id="${id}" title="Details, edit or delete" type="button">${icon('next')}</button>
    </div>
    ${open ? detailsHtml(e) : ''}
  </div>`;
}
