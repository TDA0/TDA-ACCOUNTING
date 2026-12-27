import { state } from '../state.js';
import { store } from '../services/storage.js';
import { LBP_PER_USD } from '../utils/format.js';

// ---------- exchange rate handling ----------
// Every transaction that involves a USD/LBP conversion carries its OWN
// exchange rate, captured at the moment it was recorded (manually typed,
// or defaulted to whatever rate was last used). This is what keeps
// historical transactions frozen in time: recomputing today's totals
// never re-prices a transaction from last year at today's rate — it
// always uses the rate that was actually in effect when it was entered.
//
// `currentExchangeRate` is only ever used as the *default* pre-filled
// into the form for a brand-new entry — never applied retroactively to
// an entry that already exists.
state.currentExchangeRate = LBP_PER_USD;
const RATE_KEY = 'exchangeRateSetting';
export async function loadExchangeRateSetting(){
  try{
    const res = await store.get(RATE_KEY);
    if(res && res.value){
      const parsed = JSON.parse(res.value);
      const n = Number(parsed.rate);
      if(n > 0) state.currentExchangeRate = n;
    }
  }catch(e){ /* keep default already set */ }
}
export async function saveExchangeRateSetting(){
  // Never blocks saving an entry; the cards that set the rate check the answer.
  try{ return !!(await store.set(RATE_KEY, JSON.stringify({rate: state.currentExchangeRate}))); }catch(e){ return false; }
}
// The rate actually in effect for a given entry: its own stored rate if
// present, otherwise the legacy fallback constant. NEVER mutates the
// entry — old records are read-compatible, not rewritten.
export function entryRate(e){
  const r = e && Number(e.rate);
  return (r && r > 0) ? r : LBP_PER_USD;
}
