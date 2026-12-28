// Which entries match the search and the filters, and in what order.
import { state } from '../../state.js';
import { relUSD } from '../../domain/entry-amounts.js';
import { fmtByCurrency } from '../../utils/format.js';
import { translate } from '../../i18n/index.js';

// Creation time is baked into every entry id (Date.now() in base-36 is
// the first 8 characters), so "recently added" works for all existing
// entries — whether typed in, from a bill, or from a recurring rule —
// without storing anything new. Editing an entry doesn't change its id.
function addedMs(e){
  const id = String(e.id || '');
  if(!/^[0-9a-z]{13}(-fee)?$/.test(id)) return 0;
  const n = parseInt(id.slice(0,8), 36);
  return isNaN(n) ? 0 : n;
}

const ORDER = {
  recent: (a,b)=> (addedMs(b) - addedMs(a)) || String(b.id).localeCompare(String(a.id)),
  oldest: (a,b)=> a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)),
  'amount-high': (a,b)=> relUSD(b) - relUSD(a),
  'amount-low': (a,b)=> relUSD(a) - relUSD(b),
  // Of one day, the last one added comes first, as on the Overview.
  newest: (a,b)=> b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)),
};

/* A category is found by its saved name and by its name in the language of the page. */
function categorySearch(words){
  const known = new Map();
  return (category) => {
    if(!known.has(category)) known.set(category, category.toLowerCase().includes(words) || translate(category).toLowerCase().includes(words));
    return known.get(category);
  };
}
function matchesSearch(words){
  const inCategory = categorySearch(words);
  return (e) => inCategory(e.category || '')
    || (e.note||'').toLowerCase().includes(words)
    || (e.currency||'').toLowerCase().includes(words)
    || (e.date||'').toLowerCase().includes(words)
    || String(e.amount).includes(words)
    || Number(e.amount).toFixed(2).includes(words)
    || fmtByCurrency(e.amount, e.currency).toLowerCase().includes(words);
}

/* chosen: { search, start, end, type, category, account, currency, min, max, sort }.
   Empty text and NaN mean: not chosen. */
export function findEntries({ search, start, end, type, category, account, currency, min, max, sort }){
  const tests = [
    start && (e => e.date >= start),
    end && (e => e.date <= end),
    type && (e => e.type === type),
    category && (e => e.category === category),
    account && (e => account === '_none' ? !e.accountId : (e.accountId === account || e.toAccountId === account)),
    currency && (e => e.currency === currency),
    // Amount range is compared on the USD-equivalent of each entry's own
    // frozen rate (relUSD) so mixed-currency entries can be filtered on one
    // consistent scale rather than only matching within a single currency.
    !isNaN(min) && (e => relUSD(e) >= min),
    !isNaN(max) && (e => relUSD(e) <= max),
    search && matchesSearch(search),
  ].filter(Boolean);
  return state.entries.filter(e => tests.every(test => test(e))).sort(ORDER[sort] || ORDER.newest);
}
