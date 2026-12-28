import { addRecord, forgetUnsaved, onPress } from '../../services/add-record.js';
import { saveEntries } from '../../services/records.js';
import { scheduleSyncRender } from '../../layout/refresh-pages.js';
import { ENTRIES_KEY, state } from '../../state.js';
import { $, fmtByCurrency, todayISO } from '../../utils/format.js';
import { rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { balanceAfter, notEnoughMoney } from '../../domain/enough-money.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { defaultAccountId } from '../../domain/link-entries.js';
import { otherCurrency } from '../../domain/entry-amounts.js';
import { addTransfer } from '../../services/save-transfer.js';
import { exchangeRateText, transferFields } from '../../domain/transfer.js';
import { fitAmount } from '../../components/amount-box.js';
import { accountChoices, categoryChoices, currencyChoices, drawButtons, listenToButtons } from '../../components/choice-buttons.js';
import { nudge } from '../../components/motion.js';
import { closeModal, openModal } from '../../components/dialogs.js';

// ---------- Quick Add (fast-entry FAB + modal) ----------
// A chip-based fast path to a simple entry of any type — the FAB is
// reachable from every tab. It saves on its own, so an entry that is being
// typed or edited in the full form stays as it is.
let qaType = 'expense';
let qaCategory = null;
// The account rows. A transfer uses both; every other type only the first.
const FROM = { row: 'qa-account-row', currency: 'qa-currency', accountId: '' };
const TO = { row: 'qa-to-account-row', currency: 'qa-to-currency', accountId: '', byHand: false };
const accountOf = (side) => state.accounts.find(a=>a.id===side.accountId);

const WORDS = {
  expense: ['Quick Add Expense', 'Save Expense'],
  income: ['Quick Add Income', 'Save Income'],
  salary: ['Quick Add Salary', 'Save Salary'],
  transfer: ['Quick Add Transfer', 'Save Transfer'],
};

function qaCategoryList(){
  return qaType === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
}

function qaRenderCategories(){
  const list = qaCategoryList();
  if(!qaCategory || !list.includes(qaCategory)) qaCategory = list[0] || null;
  drawButtons($('qa-category-grid'), categoryChoices(list), qaCategory, 'data-cat');
}

function qaRenderAccounts(side){
  if(!accountOf(side)) side.accountId = '';
  drawButtons($(side.row), accountChoices($(side.currency).value), side.accountId, 'data-acct');
  qaShowAmounts();
}
function qaChooseAccount(side, id){
  side.accountId = id;
  $(side.currency).value = accountOf(side).currency;
  if(side === TO) TO.byHand = true;
  qaRenderAccounts(side);
  qaUpdateTransfer(side);
}

// The chosen currencies, the size of the figures, and what stays in the account.
function qaShowAmounts(){
  for(const id of ['qa-currency', 'qa-to-currency']) drawButtons($(id + '-choices'), currencyChoices(), $(id).value);
  fitAmount('qa-amount', $('qa-currency').value);
  fitAmount('qa-to-amount', $('qa-to-currency').value);
  const account = accountOf(FROM), amount = rawAmountNumber($('qa-amount').value);
  const line = $('qa-account-row-after');
  if(!account || !(amount > 0)){ line.textContent = ''; return; }
  const fee = qaFee();
  const entry = { type: qaType, amount, accountId: account.id };
  const problem = notEnoughMoney(entry, [], fee);
  line.dataset.tone = problem ? 'bad' : '';
  line.textContent = problem || `After this entry: ${fmtByCurrency(balanceAfter(account, [], [entry, { type: 'expense', accountId: account.id, amount: fee }]), account.currency)}`;
}
const qaFee = () => qaType === 'transfer' && rawAmountNumber($('qa-fee').value) || 0;

// The amount is saved in the account's currency, so the two must agree.
function qaCurrencyChanged(side){
  const acct = accountOf(side);
  if(!acct || acct.currency !== $(side.currency).value){
    side.accountId = defaultAccountId($(side.currency).value);
    qaRenderAccounts(side);
    if(side === TO) TO.byHand = false;
  }
  qaUpdateTransfer(side);
}

// Keeps the receiving side in step. As in the full form, changing what is sent
// makes it an exchange, unless the receiving account was chosen by hand.
function qaUpdateTransfer(changed){
  if(qaType !== 'transfer'){ qaShowAmounts(); return; }
  const currency = $('qa-currency').value;
  if(changed === FROM && !TO.byHand && $('qa-to-currency').value === currency){
    $('qa-to-currency').value = otherCurrency(currency);
    TO.accountId = defaultAccountId($('qa-to-currency').value);
    qaRenderAccounts(TO);
  }
  // Between two accounts in one currency, what arrives is what was sent.
  const received = $('qa-to-amount');
  const isExchange = $('qa-to-currency').value !== currency;
  if(!isExchange) received.value = $('qa-amount').value;
  else if(received.readOnly) received.value = '';
  received.readOnly = !isExchange;
  $('qa-rate').textContent = isExchange
    ? exchangeRateText(currency, rawAmountNumber($('qa-amount').value), rawAmountNumber(received.value)) : '';
  qaShowAmounts();
}

function qaSetType(type){
  qaType = type;
  $('qa-type-toggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.qatype===type));
  $('modal-quickadd').dataset.kind = type;
  document.querySelectorAll('#modal-quickadd [data-qa-for]').forEach(el=>{ el.hidden = !el.dataset.qaFor.split(' ').includes(type); });
  [$('qa-title').textContent, $('qa-save').textContent] = WORDS[type];
  $('qa-amount-label').textContent = type === 'transfer' ? 'You send' : 'Amount';
  $('qa-account-label').textContent = type === 'transfer' ? 'From account' : 'Account';
  qaCategory = null;
  if(type === 'expense' || type === 'income') qaRenderCategories();
  qaUpdateTransfer(FROM);
}

/* Opens the window, for one account if it is given. */
export function quickAddOpen(type, account){
  const currency = account?.currency || 'USD';
  forgetUnsaved('quickadd');
  $('qa-amount').value = '';
  $('qa-note').value = '';
  $('qa-note-wrap').style.display = 'none';
  $('qa-note-toggle').textContent = '+ Add a note';
  $('qa-currency').value = currency;
  FROM.accountId = account?.id || defaultAccountId(currency);
  qaRenderAccounts(FROM);
  $('qa-to-amount').value = '';
  $('qa-fee').value = '';
  $('qa-to-currency').value = otherCurrency(currency);
  TO.accountId = defaultAccountId(otherCurrency(currency));
  TO.byHand = false;
  qaRenderAccounts(TO);
  qaSetType(type || 'expense');
  openModal('modal-quickadd');
  setTimeout(()=>{ $('qa-amount').focus(); }, 80);
}

export function setupQuickAdd() {
  document.querySelectorAll('#qa-type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=> qaSetType(btn.dataset.qatype));
  });

  for(const side of [FROM, TO]){
    listenToButtons(side.currency);
    $(side.currency).addEventListener('change', ()=> qaCurrencyChanged(side));
    $(side.row).addEventListener('click', (ev)=>{ const chip = ev.target.closest('button'); if(chip) qaChooseAccount(side, chip.dataset.acct); });
  }
  $('qa-category-grid').addEventListener('click', (ev)=>{
    const chip = ev.target.closest('button');
    if(chip){ qaCategory = chip.dataset.cat; qaRenderCategories(); }
  });
  for(const id of ['qa-amount', 'qa-to-amount']) $(id).addEventListener('input', ()=> qaUpdateTransfer());
  $('qa-fee').addEventListener('input', qaShowAmounts);

  $('modal-quickadd-close').addEventListener('click', ()=> closeModal('modal-quickadd'));
  $('btn-fab-quickadd').addEventListener('click', ()=> quickAddOpen('expense'));

  $('qa-note-toggle').addEventListener('click', ()=>{
    const showing = $('qa-note-wrap').style.display !== 'none';
    $('qa-note-wrap').style.display = showing ? 'none' : '';
    $('qa-note-toggle').textContent = showing ? '+ Add a note' : '– Hide note';
    if(!showing) $('qa-note').focus();
  });

  $('qa-amount').addEventListener('keydown', (ev)=>{
    if(ev.key !== 'Enter') return;
    ev.preventDefault();
    const received = $('qa-to-amount');
    if(qaType === 'transfer' && !received.readOnly && !received.value) received.focus();
    else $('qa-save').click();
  });
  for(const id of ['qa-to-amount', 'qa-fee']) $(id).addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter'){ ev.preventDefault(); $('qa-save').click(); } });

  onPress('qa-save', async ()=>{
    const { problem: missing, fields } = qaFields();
    const fee = qaFee();
    const problem = missing || notEnoughMoney(fields, [], fee);
    if(problem){
      toast(problem, true);
      const empty = [$('qa-amount'), $('qa-to-amount')].find(el => el.offsetParent && !(rawAmountNumber(el.value) > 0));
      if(empty){ empty.focus(); nudge(empty.parentElement); }
      else nudge($('qa-account-row-after'));
      return;
    }
    const words = $('qa-save').textContent;
    $('qa-save').textContent = 'Saving…';
    const entry = { date: todayISO(), ...fields, note: $('qa-note').value.trim(), receipt: null };
    const ok = fields.type === 'transfer' ? await addTransfer('quickadd', entry, fee)
      : await addRecord('quickadd', ENTRIES_KEY, v => v, entry, ()=> saveEntries('Entry saved'));
    $('qa-save').textContent = words;
    if(!ok) return; // the window stays open, so nothing has to be typed again
    closeModal('modal-quickadd');
    await addWaitingPayments();
    scheduleSyncRender();
  });
}

// What to save, or what is still missing: { fields } or { problem }.
function qaFields(){
  const acct = accountOf(FROM);
  const amount = rawAmountNumber($('qa-amount').value);
  if(qaType === 'transfer'){
    return transferFields({ account: acct, amount },
      { account: accountOf(TO), amount: rawAmountNumber($('qa-to-amount').value) });
  }
  if(!(amount > 0)) return { problem: 'Enter an amount greater than 0' };
  if(!acct) return { problem: 'Choose an account' };
  return { fields: {
    type: qaType, currency: acct.currency, amount,
    category: qaType === 'salary' ? 'Salary' : qaCategory || 'Other',
    accountId: acct.id, rate: state.currentExchangeRate,
  } };
}
