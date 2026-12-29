// Choices shown as buttons instead of a closed list. The <select id="x"> stays the one that
// holds the value, only out of sight, and its buttons stand in <div id="x-choices">.
import { computeAccountBalance } from '../domain/balances.js';
import { accountTypeIcon, state } from '../state.js';
import { escapeHtml } from '../utils/amount-input.js';
import { $, fmtByCurrency } from '../utils/format.js';

const drawn = new WeakMap(); // group -> the HTML it was drawn from, before it was translated

/* Draws `choices` ({ value, className, html, hidden }) and marks the chosen one. Buttons that stay
   the same are left alone, so the one that was pressed keeps the focus. */
export function drawButtons(group, choices, chosen, attribute = 'data-value') {
  const part = group.closest('.folds');
  if (!choices.length && part && (part.hidden || part.style.display === 'none')) return; // it folds away with its buttons in it
  const html = choices.map(({ value, className = '', html: words }) =>
    `<button class="${className}" ${attribute}="${escapeHtml(value)}" type="button">${words}</button>`).join('');
  if (drawn.get(group) !== html) {
    group.innerHTML = html;
    drawn.set(group, html);
  }
  [...group.children].forEach((button, i) => {
    const on = choices[i].value === chosen;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
    button.hidden = !!choices[i].hidden;
  });
}

export const currencyChoices = () => ['USD', 'LBP'].map((value) => ({ value, html: value }));
export const categoryChoices = (names) => names.map((value) => ({
  value, className: 'qa-chip', html: `<span data-saved>${escapeHtml(value)}</span>`,
}));
/* Every account with what it holds. Only those in `currency` are shown. */
export const accountChoices = (currency) => state.accounts.map((account) => ({
  value: account.id,
  className: 'qa-acct-chip',
  hidden: account.currency !== currency,
  html: `<span class="qa-acct-chip__icon" aria-hidden="true">${accountTypeIcon(account.type)}</span>
    <span class="qa-acct-chip__words"><span data-saved>${escapeHtml(account.name)}</span> <b>${fmtByCurrency(computeAccountBalance(account), account.currency)}</b></span>`,
}));

/* Pressing a button chooses it in its list, as if it was picked there. */
export function listenToButtons(selectId) {
  $(selectId + '-choices').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    const select = $(selectId);
    if (!button || select.value === button.dataset.value) return;
    select.value = button.dataset.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
