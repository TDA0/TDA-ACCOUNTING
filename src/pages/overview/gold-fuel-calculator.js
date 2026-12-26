import { state } from '../../state.js';
import { $, fmtLBP, fmtUSD } from '../../utils/format.js';
import { entryRate } from '../../domain/exchange-rate.js';
import { GOLD_KARATS, lastGoldPriceUSD } from './gold-price.js';
import { fuelPrices } from './fuel-prices.js';
import { attachAmountFormatter, rawAmountNumber } from '../../utils/amount-input.js';

// ---------- gold & fuel calculator (Overview card) ----------
// Prices whatever grams/liters/bottles the person types in, using the
// live gold spot price and the fuel prices saved just above. Cooking
// gas is the one exception: Lebanon prices it per 10kg bottle, not per
// liter, so its quantity field and math both switch to "bottles".
const FUEL_LABELS = { octane95: '95 Octane', octane98: '98 Octane', diesel: 'Diesel', gas: 'Cooking gas' };
export function initGoldFuelCalculator(){
  const toggle = $('calc-type-toggle');
  if(!toggle) return;
  attachAmountFormatter('calc-gold-grams');
  attachAmountFormatter('calc-fuel-qty');
  let calcType = 'gold';
  toggle.querySelectorAll('button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      calcType = btn.dataset.type;
      toggle.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b===btn));
      $('calc-gold-row').style.display = calcType === 'gold' ? '' : 'none';
      $('calc-fuel-row').style.display = calcType === 'fuel' ? '' : 'none';
      renderGoldFuelCalc();
    });
  });
  $('calc-gold-karat').addEventListener('change', renderGoldFuelCalc);
  $('calc-gold-grams').addEventListener('input', renderGoldFuelCalc);
  $('calc-fuel-type').addEventListener('change', ()=>{
    const isGas = $('calc-fuel-type').value === 'gas';
    $('calc-fuel-qty-label').textContent = isGas ? 'Bottles (10kg)' : 'Liters';
    $('calc-fuel-qty').placeholder = isGas ? 'e.g. 1' : 'e.g. 20';
    renderGoldFuelCalc();
  });
  $('calc-fuel-qty').addEventListener('input', renderGoldFuelCalc);
  window.__calcType = () => calcType;
  renderGoldFuelCalc();
}
export function renderGoldFuelCalc(){
  const resultEl = $('calc-result'), statusEl = $('calc-status');
  if(!resultEl || !window.__calcType) return;
  const calcType = window.__calcType();
  if(calcType === 'gold'){
    const grams = rawAmountNumber($('calc-gold-grams').value);
    const karat = $('calc-gold-karat').value;
    if(!lastGoldPriceUSD){
      resultEl.textContent = '≈ $0.00';
      statusEl.textContent = '⚠️ Live gold price not available yet';
      statusEl.style.color = 'var(--brick)';
      return;
    }
    if(!grams || grams <= 0){
      resultEl.textContent = '≈ $0.00';
      statusEl.textContent = 'Enter a weight in grams';
      statusEl.style.color = 'var(--muted)';
      return;
    }
    const perGramUSD = (lastGoldPriceUSD / 31.1034768) * GOLD_KARATS[karat];
    const totalUSD = perGramUSD * grams;
    const totalLBP = totalUSD * state.currentExchangeRate;
    resultEl.textContent = '≈ ' + fmtUSD(totalUSD) + ' · ' + Math.round(totalLBP).toLocaleString('en-US') + ' LBP';
    statusEl.textContent = grams + 'g of ' + karat.replace('k','') + 'K at ' + fmtUSD(perGramUSD) + '/g';
    statusEl.style.color = 'var(--muted)';
  } else {
    const fuelType = $('calc-fuel-type').value;
    const qty = rawAmountNumber($('calc-fuel-qty').value);
    const unitPriceLBP = fuelPrices[fuelType];
    const isGas = fuelType === 'gas';
    if(!unitPriceLBP){
      resultEl.textContent = '≈ $0.00';
      statusEl.textContent = '⚠️ Set the ' + FUEL_LABELS[fuelType] + ' price in the card above';
      statusEl.style.color = 'var(--brick)';
      return;
    }
    if(!qty || qty <= 0){
      resultEl.textContent = '≈ $0.00';
      statusEl.textContent = isGas ? 'Enter a number of bottles' : 'Enter a quantity in liters';
      statusEl.style.color = 'var(--muted)';
      return;
    }
    const totalLBP = unitPriceLBP * qty;
    const totalUSD = totalLBP / state.currentExchangeRate;
    resultEl.textContent = '≈ ' + fmtUSD(totalUSD) + ' · ' + Math.round(totalLBP).toLocaleString('en-US') + ' LBP';
    statusEl.textContent = qty + (isGas ? ' bottle(s) of ' : 'L of ') + FUEL_LABELS[fuelType];
    statusEl.style.color = 'var(--muted)';
  }
}
// USD-equivalent of an entry's original amount, using THAT entry's own
// frozen rate. This is the one function every mixed-currency total,
// ranking, average, or comparison in the app should go through — never
// a live/global rate applied after the fact.
export function relUSD(e){ return e.currency === 'USD' ? e.amount : e.amount / entryRate(e); }
// LBP-equivalent counterpart to relUSD(), using the same per-entry frozen
// rate. Lets statistics show a fully LBP-denominated view of mixed-
// currency totals without ever re-deriving a rate after the fact.
export function relLBP(e){ return e.currency === 'LBP' ? e.amount : e.amount * entryRate(e); }
// Global account-name lookup usable from any stats/report helper,
// regardless of which local scope defined its own acctName() shorthand.
export function accountNameOf(id){
  if(!id) return 'No account';
  const a = state.accounts.find(x=>x.id===id);
  return a ? a.name : 'Deleted account';
}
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
