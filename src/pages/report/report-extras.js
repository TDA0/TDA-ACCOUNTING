// The parts of the report that show the accounts and count the birthdays.
import { state } from '../../state.js';
import { computeAccountBalance } from '../../domain/balances.js';
import { countBirthdays } from '../../domain/birthdays.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { balance, change, entriesBefore, entriesUpTo, tilesHtml } from './report-parts.js';

// Every account as it stood at the start and end of the period, so an old
// report never shows today's balances. The totals are the balance on the cover.
export function accountsHtml(period){
  if(!state.accounts.length) return '';
  const before = entriesBefore(period.start), upTo = entriesUpTo(period.end);
  const row = (cls, name, cur, open, close) => `<tr${cls ? ` class="${cls}"` : ''}>
      <td class="ra-name">${name}</td>
      <td class="num" data-l="Opening">${balance(cur, open)}</td>
      <td class="num" data-l="Change">${change(cur, close - open)}</td>
      <td class="num strong" data-l="Closing">${balance(cur, close)}</td>
    </tr>`;
  const rows = ['USD', 'LBP'].map(cur => {
    const accounts = state.accounts.filter(a => (a.currency === 'LBP') === (cur === 'LBP'))
      .map(a => ({ a, open: computeAccountBalance(a, before), close: computeAccountBalance(a, upTo) }));
    const sum = key => accounts.reduce((total, x) => total + x[key], 0);
    return accounts.map(({ a, open, close }) =>
      row('', `<span data-saved>${escapeHtml(a.name)}</span>`, cur, open, close)).join('')
      + (accounts.length > 1 ? row('sub-row', `Total ${cur}`, cur, sum('open'), sum('close')) : '');
  }).join('');
  return `
    <div class="report-section"><h3>Accounts</h3>
      <p class="rpt-note">The balance of each account at the start and end of this period.</p>
      <table class="report-table rpt-acc-table">
        <thead><tr><th>Account</th><th class="num">Opening</th><th class="num">Change</th><th class="num">Closing</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

// How many birthdays fall in the reported periods. Left out when none are saved.
export function birthdaysHtml(periods){
  if(!state.birthdays.length || !periods.length) return '';
  const count = { family: 0, friend: 0, mine: 0 };
  periods.forEach(p => {
    const found = countBirthdays(p.start, p.end);
    Object.keys(count).forEach(who => { count[who] += found[who]; });
  });
  return `
    <div class="report-section"><h3>Birthdays</h3>
      ${tilesHtml([
        { label: 'Birthdays in this period', value: count.family + count.friend + count.mine },
        { label: 'Family', value: count.family },
        { label: 'Friends', value: count.friend },
        { label: 'Your birthday', value: count.mine },
      ])}
    </div>`;
}
