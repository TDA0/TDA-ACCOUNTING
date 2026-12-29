// One entry in a short list, such as the latest entries on Overview and of an account.
import { icon } from '../icons/icons.js';
import { escapeHtml } from '../utils/amount-input.js';
import { dayName } from '../utils/format.js';

/* kind: 'in', 'out' or 'move'. amount is written as given; what is safe HTML that says what it was.
   Without now the day is left out, for a list that is all of one day. */
export function entryRowHtml(entry, { kind, amount, what = `<span>${escapeHtml(entry.type)}</span>`, now }) {
  return `
    <div class="ov-entry ov-entry--${kind}">
      <span class="ov-entry__icon">${icon(entry.type === 'transfer' ? 'move' : kind)}</span>
      <div class="ov-entry__what">
        <strong data-saved>${escapeHtml(entry.category)}</strong>
        <b class="ov-entry__amount">${amount}</b>
        <span class="ov-entry__sub">${what}${now ? ` · <span>${escapeHtml(dayName(entry.date, now))}</span>` : ''}</span>
      </div>
    </div>`;
}
