// What the entry form shows about the entry being typed: the chosen buttons, what each
// account will hold, and the summary with the Add button. It only reads the form.
import { fitAmount } from '../../components/amount-box.js';
import { accountChoices, categoryChoices, currencyChoices, drawButtons } from '../../components/choice-buttons.js';
import { play } from '../../components/motion.js';
import { balanceAfter, notEnoughMoney } from '../../domain/enough-money.js';
import { withItsFee } from '../../domain/transfer-fee.js';
import { icon } from '../../icons/icons.js';
import { editedIndex } from '../../services/add-record.js';
import { state } from '../../state.js';
import { rawAmountNumber } from '../../utils/amount-input.js';
import { $, dayName, fmtByCurrency, isoLocal, todayISO } from '../../utils/format.js';

const TYPE_NAMES = { expense: 'Expense', income: 'Income', salary: 'Salary', transfer: 'Transfer / Exchange' };
const SIGNS = { expense: '-', income: '+', salary: '+', transfer: '' };
const accountIn = (id) => state.accounts.find((a) => a.id === $(id).value);
const amountIn = (id) => rawAmountNumber($(id).value) || 0;

/* The entry as it would be saved now, as far as it is typed. */
function draft() {
  const type = state.currentType, isTransfer = type === 'transfer';
  const from = accountIn('f-account'), to = isTransfer ? accountIn('f-to-account') : undefined;
  const amount = amountIn('f-amount'), fee = isTransfer ? amountIn('f-fee') : 0;
  const currency = $('f-currency').value, toCurrency = $('f-to-currency').value;
  const entry = {
    type, amount, accountId: from?.id, toAccountId: to?.id,
    toAmount: toCurrency === currency ? amount : amountIn('f-to-amount'),
  };
  const at = editedIndex(state.entries, state.editingId);
  return { entry, from, to, fee, currency, toCurrency, replaced: at === -1 ? [] : withItsFee(state.entries[at]) };
}

/* The line under the accounts: what stays there, or why it can't be paid. */
function showAfter(lineId, account, { entry, fee, replaced }, problem = '') {
  const added = [entry, { type: 'expense', accountId: entry.accountId, amount: fee }];
  const words = account && entry.amount
    ? problem || `After this entry: ${fmtByCurrency(balanceAfter(account, replaced, added), account.currency)}` : '';
  write($(lineId), words);
  $(lineId).dataset.tone = problem ? 'bad' : '';
  return words;
}

const written = new WeakMap(); // element -> the English words in it
function write(el, words) {
  if ((written.get(el) ?? '') === words) return false;
  written.set(el, words);
  el.textContent = words;
  return true;
}
/* A row of the summary. It is only there when it says something, and a new answer slips in. */
function showRow(id, words) {
  const cell = $('ticket-' + id), row = cell.parentElement;
  const isNew = row.hidden;
  row.hidden = !words;
  if (write(cell, words) && words) play(isNew ? row : cell, [{ opacity: 0, translate: '0 6px' }, {}], { duration: 260 });
}

function showTicket(now, problem, after) {
  const { entry, from, to, fee, currency, toCurrency } = now;
  const isTransfer = entry.type === 'transfer';
  write($('ticket-type'), TYPE_NAMES[entry.type]);
  const amount = (entry.amount ? SIGNS[entry.type] : '') + fmtByCurrency(entry.amount, currency);
  write($('ticket-amount'), amount);
  $('ticket-amount').style.setProperty('--chars', amount.length);
  write($('ticket-after'), problem ? 'Not enough money in this account' : after || 'Enter an amount');
  $('ticket-after').dataset.tone = problem ? 'bad' : '';
  write($('ticket-account-label'), isTransfer ? 'From account' : 'Account');
  showRow('date', dayName($('f-date').value || todayISO(), new Date()));
  showRow('account', from?.name ?? '');
  showRow('to-account', to?.name ?? '');
  showRow('received', isTransfer && entry.toAmount ? fmtByCurrency(entry.toAmount, toCurrency) : '');
  showRow('fee', fee ? fmtByCurrency(fee, currency) : '');
  showRow('category', isTransfer || entry.type === 'salary' ? '' : $('f-category').value);
  showRow('note', $('f-note').value.trim());
  showRow('receipt', state.currentReceipt ? state.currentReceipt.name || 'Receipt' : '');
}

const daysBack = (n) => { const now = new Date(); return isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n)); };

/* Call after the form was changed by the code. What the person changes is followed by itself. */
export function showEntry() {
  const now = draft();
  const { entry, currency, toCurrency } = now;
  $('panel-add').dataset.kind = entry.type;
  drawButtons($('f-currency-choices'), currencyChoices(), currency);
  drawButtons($('f-to-currency-choices'), currencyChoices(), toCurrency);
  drawButtons($('f-account-choices'), accountChoices(currency), $('f-account').value);
  drawButtons($('f-to-account-choices'), accountChoices(toCurrency), $('f-to-account').value);
  drawButtons($('f-category-choices'), categoryChoices([...$('f-category').options].map((o) => o.value)), $('f-category').value);
  document.querySelectorAll('#f-day-chips button').forEach((b) => b.classList.toggle('on', $('f-date').value === daysBack(+b.dataset.back)));
  fitAmount('f-amount', currency);
  fitAmount('f-to-amount', toCurrency);

  const problem = entry.amount ? notEnoughMoney(entry, now.replaced, now.fee) : '';
  const after = showAfter('f-account-after', now.from, now, problem);
  showAfter('f-to-account-after', now.to, now);
  showTicket(now, problem, after);
}

/* The entry is saved: its summary is torn off with a check mark, and an empty one takes its place. */
export function tearOffTicket() {
  const ticket = $('entry-ticket');
  const box = ticket.getBoundingClientRect();
  if (!box.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const torn = ticket.cloneNode(true);
  torn.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  torn.removeAttribute('id');
  torn.classList.add('ticket--torn');
  torn.inert = true;
  Object.assign(torn.style, { top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px` });
  torn.insertAdjacentHTML('beforeend', `<span class="ticket__stamp">${icon('check')}</span>`);
  document.body.append(torn);
  const flight = play(torn, [
    { translate: '0 0', rotate: '0deg', opacity: 1 },
    { translate: '0 0', rotate: '0deg', opacity: 1, offset: 0.45, easing: 'cubic-bezier(0.5, 0, 0.75, 0)' },
    { translate: '0 -120px', rotate: '-3deg', opacity: 0 },
  ], { duration: 1000, easing: 'linear' });
  play(ticket, [{ opacity: 0, translate: '0 24px' }, {}], { duration: 420, delay: 560 });
  // The timer covers a tab that goes to the background, where animations stop.
  setTimeout(() => torn.remove(), flight ? 1000 : 0);
}

export function setupEntrySummary() {
  // After the form's own listeners, which may change other fields as well.
  for (const kind of ['input', 'change']) $('panel-add').addEventListener(kind, showEntry);
  $('f-day-chips').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    $('f-date').value = daysBack(+button.dataset.back);
    showEntry();
  });
}
