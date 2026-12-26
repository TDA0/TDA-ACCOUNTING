import { state } from '../state.js';
import { accountTypeLabel } from '../state.js';
import { entryRate } from '../domain/exchange-rate.js';

// ---------- Excel (.xlsx) export ----------
// A single workbook with one sheet per data type. Receipt images are left
// out of the sheet cells (a base64 photo would make the file unwieldy and
// is awkward to view in a spreadsheet) — a "has receipt" column flags
// which rows have one, and the full image lives in the JSON backup below.
function workbookSheets(){
  const acctName = (id) => { const a = state.accounts.find(x=>x.id===id); return a ? a.name : ''; };
  const sheets = [];

  const txRows = state.entries.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(e => ({
    Date: e.date, Type: e.type, Currency: e.currency, Amount: e.amount,
    'Exchange Rate (LBP/$)': e.type === 'transfer' ? '' : entryRate(e),
    Category: e.category, Note: e.note || '',
    Account: acctName(e.accountId),
    'To Account': e.type === 'transfer' ? acctName(e.toAccountId) : '',
    'To Amount': e.type === 'transfer' && e.toAmount != null ? e.toAmount : '',
    'Has Receipt': e.receipt ? 'yes' : 'no'
  }));
  sheets.push(toSheet('Transactions', txRows));

  const catRows = [
    ...state.EXPENSE_CATS.map(c => ({ Type:'expense', Category:c })),
    ...state.INCOME_CATS.map(c => ({ Type:'income', Category:c }))
  ];
  sheets.push(toSheet('Categories', catRows));

  const acctRows = state.accounts.map(a => ({ ID:a.id, Name:a.name, Type:accountTypeLabel(a.type), Currency:a.currency, 'Starting Balance':a.startingBalance }));
  sheets.push(toSheet('Accounts', acctRows));

  const budgetRows = [
    { Scope:'Overall', Category:'', USD: state.budgets.overallUSD || 0, LBP: state.budgets.overallLBP || 0 },
    ...state.budgets.categories.map(b => ({ Scope:'Category', Category:b.category, USD: b.usd || 0, LBP: b.lbp || 0 }))
  ];
  sheets.push(toSheet('Budgets', budgetRows));

  const recRows = state.recurring.map(r => ({
    ID:r.id, Name:r.name, Type:r.type, Amount:r.amount, Currency:r.currency,
    Category:r.category, Account: acctName(r.accountId), Frequency:r.frequency,
    'Start Date':r.startDate, 'Next Date':r.nextDate, 'End Date': r.endDate || '', Active: r.active ? 'yes' : 'no'
  }));
  sheets.push(toSheet('Recurring', recRows));

  return sheets;
}

// Rows are plain objects whose keys are the column headings.
function toSheet(sheet, rows){
  const headings = Object.keys(rows[0] || {});
  const cell = (value) => (value === '' || value == null ? null : { value, type: typeof value === 'number' ? Number : String });
  return { sheet, data: [headings.map(value => ({ value, fontWeight: 'bold' })), ...rows.map(row => headings.map(h => cell(row[h])))] };
}

// The spreadsheet library is only downloaded when someone exports.
export async function downloadWorkbook(fileName){
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  await writeExcelFile(workbookSheets()).toFile(fileName);
}
