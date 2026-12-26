// Entry amounts in the other currency, always at the rate stored on the entry.
import { entryRate } from './exchange-rate.js';
import { fmtLBP, fmtUSD } from '../utils/format.js';

// USD-equivalent of an entry's original amount, using THAT entry's own
// frozen rate. This is the one function every mixed-currency total,
// ranking, average, or comparison in the app should go through — never
// a live/global rate applied after the fact.
export function relUSD(e){ return e.currency === 'USD' ? e.amount : e.amount / entryRate(e); }
// LBP-equivalent counterpart to relUSD(), using the same per-entry frozen
// rate. Lets statistics show a fully LBP-denominated view of mixed-
// currency totals without ever re-deriving a rate after the fact.
export function relLBP(e){ return e.currency === 'LBP' ? e.amount : e.amount * entryRate(e); }
// The converted value of an entry's original amount in the *other*
// currency (e.g. the LBP-equivalent of a USD entry), using the same
// frozen per-entry rate — this is the "converted value" preserved
// alongside the original amount/currency/rate for every transaction.
export function convertedValue(e){
  return e.currency === 'USD' ? e.amount * entryRate(e) : e.amount / entryRate(e);
}
export function otherCurrency(c){ return c === 'USD' ? 'LBP' : 'USD'; }
export function fmtConverted(e){
  return e.currency === 'USD' ? fmtLBP(convertedValue(e)) : fmtUSD(convertedValue(e));
}
