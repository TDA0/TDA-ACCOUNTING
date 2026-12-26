import { state } from '../state.js';
import { accountTypeLabel } from '../state.js';
import { entryRate } from '../domain/exchange-rate.js';
import { convertedValue, otherCurrency } from '../pages/overview/gold-fuel-calculator.js';

// ---------- CSV export ----------
export function csvEscape(v){
  let s = v === null || v === undefined ? '' : String(v);
  // Formula-injection guard: category/note/name/email fields can contain
  // arbitrary user-typed text, and this same helper is used when an
  // admin exports another user's data. Spreadsheet apps (Excel, Sheets,
  // LibreOffice) treat a cell starting with =, +, -, @, or a leading
  // tab/CR as a formula when a CSV is opened, which can run code or
  // exfiltrate data on whoever opens the file. Prefixing a single quote
  // neutralizes that without changing the visible value for normal data.
  // Real numbers can't carry a formula, so a negative balance stays a number.
  if(typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
}
export function entriesToCsv(list){
  const acctName = (id) => { const a = state.accounts.find(x=>x.id===id); return a ? a.name : ''; };
  const header = ['date','type','currency','amount','exchange_rate_lbp_per_usd','converted_currency','converted_value','category','note','account','to_account','to_amount','has_receipt'];
  const rows = list.slice().sort((a,b)=> a.date.localeCompare(b.date))
    .map(e => [
      e.date, e.type, e.currency, e.amount,
      e.type === 'transfer' ? '' : entryRate(e),
      e.type === 'transfer' ? '' : otherCurrency(e.currency),
      e.type === 'transfer' ? '' : Number(convertedValue(e).toFixed(2)),
      e.category, e.note || '',
      acctName(e.accountId),
      e.type === 'transfer' ? acctName(e.toAccountId) : '',
      e.type === 'transfer' && e.toAmount != null ? e.toAmount : '',
      e.receipt ? 'yes' : 'no'
    ].map(csvEscape).join(','));
  return header.join(',') + '\n' + rows.join('\n');
}
// Categories, accounts, budgets, and recurring rules each get their own
// CSV export too, so the whole account — not just the transaction log —
// can be reviewed or reconstructed from spreadsheet files alone.
export function categoriesToCsv(){
  const header = ['type','category'];
  const rows = [
    ...state.EXPENSE_CATS.map(c => ['expense', c]),
    ...state.INCOME_CATS.map(c => ['income', c])
  ].map(r => r.map(csvEscape).join(','));
  return header.join(',') + '\n' + rows.join('\n');
}
export function accountsToCsv(){
  const header = ['id','name','type','currency','starting_balance'];
  const rows = state.accounts.map(a => [a.id, a.name, accountTypeLabel(a.type), a.currency, a.startingBalance]).map(r => r.map(csvEscape).join(','));
  return header.join(',') + '\n' + rows.join('\n');
}
export function budgetsToCsv(){
  const header = ['scope','category','usd','lbp'];
  const rows = [
    ['overall', '', state.budgets.overallUSD || 0, state.budgets.overallLBP || 0],
    ...state.budgets.categories.map(b => ['category', b.category, b.usd || 0, b.lbp || 0])
  ].map(r => r.map(csvEscape).join(','));
  return header.join(',') + '\n' + rows.join('\n');
}
export function recurringToCsv(){
  const acctName = (id) => { const a = state.accounts.find(x=>x.id===id); return a ? a.name : ''; };
  const header = ['id','name','type','amount','currency','category','account','frequency','start_date','next_date','end_date','active'];
  const rows = state.recurring.map(r => [
    r.id, r.name, r.type, r.amount, r.currency, r.category, acctName(r.accountId),
    r.frequency, r.startDate, r.nextDate, r.endDate || '', r.active ? 'yes' : 'no'
  ]).map(row => row.map(csvEscape).join(','));
  return header.join(',') + '\n' + rows.join('\n');
}
