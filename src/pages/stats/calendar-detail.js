// What opens below a day, month or year of the calendar on Statistics.
import { entryRowHtml } from '../../components/entry-row.js';
import { showFirst } from '../../components/show-all.js';
import { accountNameOf } from '../../domain/balances.js';
import { icon } from '../../icons/icons.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { fmtByCurrency } from '../../utils/format.js';

const ENTRIES_SHOWN = 5;
const CURRENCIES = ['USD', 'LBP'];

/* One line per direction, with only the currencies that were used. */
function sumHtml(word, kind, totals){
  const amounts = CURRENCIES.filter(c => totals[c.toLowerCase()]).map(c => `<span class="cal-sum-amt">${fmtByCurrency(totals[c.toLowerCase()], c)}</span>`).join('');
  return amounts && `<div class="cal-sum cal-sum--${kind}"><span class="cal-sum__name">${icon(kind)}<span>${word}</span></span>${amounts}</div>`;
}

function entryHtml(e){
  const kind = e.type === 'expense' ? 'out' : e.type === 'transfer' ? 'move' : 'in';
  const sign = { out: '-', in: '+', move: '' }[kind];
  const what = `<span>${escapeHtml(e.type)}</span>`
    + (e.type !== 'transfer' && e.accountId ? ` · <span data-saved>${escapeHtml(accountNameOf(e.accountId))}</span>` : '')
    + (e.note ? ` · <span translate="no">${escapeHtml(e.note)}</span>` : '');
  return entryRowHtml(e, { kind, amount: sign + fmtByCurrency(e.amount, e.currency), what });
}

/* A day with a single entry shows only that entry, which already says it all.
   cell: the period that was pressed, totals: what it adds up to, entries: the entries
   of a day. inside: the words of the button that opens a month or a year. */
export function detailElement({ cell, totals, entries, inside }){
  const { count, transfers } = totals;
  const money = count - transfers;
  const detail = document.createElement('div');
  detail.className = 'cal-detail';
  detail.id = 'cal-day-detail';
  detail.innerHTML = `
    <div class="cal-detail__head">
      <div>
        <div class="cdd-date">${cell.title}</div>
        <div class="cdd-meta">${count} ${count === 1 ? 'entry' : 'entries'}</div>
      </div>
      <button aria-label="Close" class="btn icon" data-cal-close type="button">${icon('close')}</button>
    </div>
    ${money > 1 || (money && !entries) ? `<div class="cal-totals">${sumHtml('Income', 'in', totals.income)}${sumHtml('Expenses', 'out', totals.expense)}</div>` : ''}
    ${transfers ? `<div class="cdd-meta">${transfers} ${transfers === 1 ? 'transfer' : 'transfers'}, not counted as income or expense</div>` : ''}
    ${entries ? `<div class="cal-entries" id="cal-day-entries">${entries.map(entryHtml).join('')}</div>` : ''}
    ${inside ? `<button class="btn small quiet" data-cal-inside type="button">${inside}</button>` : ''}`;
  const list = detail.querySelector('.cal-entries');
  if(list) showFirst(list, [...list.children], ENTRIES_SHOWN);
  return detail;
}
