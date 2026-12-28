// One entry in a short list, such as the latest entries on Overview and of an account.
import { icon } from '../icons/icons.js';
import { escapeHtml } from '../utils/amount-input.js';
import { isoLocal } from '../utils/format.js';

function dayName(iso, now) {
  const day = new Date(iso + 'T00:00:00');
  if (iso === isoLocal(now)) return 'Today';
  if (iso === isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  if (Number.isNaN(day.getTime())) return iso;
  return day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(day.getFullYear() === now.getFullYear() ? { weekday: 'short' } : { year: 'numeric' }) });
}

/* kind: 'in', 'out' or 'move'. amount is written as given; what is safe HTML that says what it was. */
export function entryRowHtml(entry, { kind, amount, what = `<span>${escapeHtml(entry.type)}</span>`, now }) {
  return `
    <div class="ov-entry ov-entry--${kind}">
      <span class="ov-entry__icon">${icon(entry.type === 'transfer' ? 'move' : kind)}</span>
      <div class="ov-entry__what">
        <strong data-saved>${escapeHtml(entry.category)}</strong>
        <b class="ov-entry__amount">${amount}</b>
        <span class="ov-entry__sub">${what} · <span>${escapeHtml(dayName(entry.date, now))}</span></span>
      </div>
    </div>`;
}
