import { state } from '../../state.js';
import { $, fmtUSD } from '../../utils/format.js';
import { GOLD_KARATS, lastGoldPriceUSD } from './gold-price.js';
import { fuelPrices, gasPerKg } from './fuel-prices.js';
import { attachAmountFormatter, rawAmountNumber } from '../../utils/amount-input.js';

// ---------- gold & fuel calculator (Overview card) ----------
// Prices whatever grams/liters/bottles the person types in, using the
// live gold spot price and the fuel prices saved just above. Cooking
// gas is the one exception: Lebanon prices it per 10kg bottle, not per
// liter, so it is counted in those bottles, or in kg for other sizes.
const LITERS = { label: 'Liters', example: 'e.g. 20', ask: 'Enter a quantity in liters', short: 'L', per: 'L' };
const UNITS = {
  gas: { label: 'Bottles (10kg)', example: 'e.g. 1', ask: 'Enter a number of bottles', short: 'bottle(s)', per: 'bottle' },
  gasKg: { label: 'Kilograms', example: 'e.g. 12', ask: 'Enter a weight in kilograms', short: 'kg', per: 'kg' },
};
const unitOf = (fuelType) => UNITS[fuelType] || LITERS;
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
    const unit = unitOf($('calc-fuel-type').value);
    $('calc-fuel-qty-label').textContent = unit.label;
    $('calc-fuel-qty').placeholder = unit.example;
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
      statusEl.textContent = 'Live gold price not available yet';
      statusEl.dataset.tone = 'bad';
      return;
    }
    if(!grams || grams <= 0){
      resultEl.textContent = '≈ $0.00';
      statusEl.textContent = 'Enter a weight in grams';
      statusEl.dataset.tone = 'muted';
      return;
    }
    const perGramUSD = (lastGoldPriceUSD / 31.1034768) * GOLD_KARATS[karat];
    const totalUSD = perGramUSD * grams;
    const totalLBP = totalUSD * state.currentExchangeRate;
    resultEl.textContent = '≈ ' + fmtUSD(totalUSD) + ' · ' + Math.round(totalLBP).toLocaleString('en-US') + ' LBP';
    statusEl.textContent = grams + 'g of ' + karat.replace('k','') + 'K at ' + fmtUSD(perGramUSD) + '/g';
    statusEl.dataset.tone = 'muted';
  } else {
    const fuelType = $('calc-fuel-type').value;
    const qty = rawAmountNumber($('calc-fuel-qty').value);
    const unitPriceLBP = fuelType === 'gasKg' ? gasPerKg() : fuelPrices[fuelType];
    if(!unitPriceLBP){
      resultEl.textContent = '≈ $0.00';
      statusEl.textContent = 'Set this price in the card above';
      statusEl.dataset.tone = 'bad';
      return;
    }
    if(!qty || qty <= 0){
      resultEl.textContent = '≈ $0.00';
      statusEl.textContent = unitOf(fuelType).ask;
      statusEl.dataset.tone = 'muted';
      return;
    }
    const totalLBP = unitPriceLBP * qty;
    const totalUSD = totalLBP / state.currentExchangeRate;
    resultEl.textContent = '≈ ' + fmtUSD(totalUSD) + ' · ' + Math.round(totalLBP).toLocaleString('en-US') + ' LBP';
    statusEl.textContent = qty + ' ' + unitOf(fuelType).short + ' at ' + Math.round(unitPriceLBP).toLocaleString('en-US') + ' LBP/' + unitOf(fuelType).per;
    statusEl.dataset.tone = 'muted';
  }
}
