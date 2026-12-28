import { $ } from '../../utils/format.js';
import { attachAmountFormatter, rawAmountNumber } from '../../utils/amount-input.js';
import { COINS, MONEY, MORE_COINS, priceInUSD } from './crypto-prices.js';

// ---------- crypto calculator (Overview card) ----------
// Any coin or currency into any other, through their prices in USD.
const isMoney = (code) => MONEY.some((m) => m.code === code);
const amountIn = (options) => new Intl.NumberFormat('en-US', options);
const cents = amountIn({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
const coinParts = amountIn({ maximumFractionDigits: 8 });
const tiny = amountIn({ maximumSignificantDigits: 4 });
// An amount too small for the usual decimals shows its first digits, never a zero.
function amountText(value, code){
  const smallest = isMoney(code) ? 0.01 : 0.00000001;
  const format = value > 0 && value < smallest ? tiny : isMoney(code) ? cents : coinParts;
  return `${format.format(value)} ${code}`;
}

export function renderCryptoCalculator(){
  const from = $('crypto-calc-from').value, to = $('crypto-calc-to').value;
  if(!from) return; // the lists are not filled yet
  const amount = rawAmountNumber($('crypto-calc-amount').value);
  const rate = priceInUSD(from) / priceInUSD(to);
  const known = Number.isFinite(rate);
  $('crypto-calc-result').textContent = '≈ ' + (known && !Number.isNaN(amount) ? amountText(amount * rate, to) : '—');
  $('crypto-calc-rate').textContent = known ? `1 ${from} = ${amountText(rate, to)}` : '';
  $('crypto-calc-status').textContent = known ? '' : 'Price unavailable';
  $('crypto-calc-status').dataset.tone = known ? 'muted' : 'bad';
}

const options = (list) => list.map(({ code, name }) => `<option value="${code}">${name === code ? code : `${code} · ${name}`}</option>`).join('');
export function initCryptoCalculator(){
  const from = $('crypto-calc-from'), to = $('crypto-calc-to');
  for(const [select, first] of [[from, 'BTC'], [to, 'USD']]){
    select.innerHTML = `<optgroup label="Cryptocurrencies">${options([...COINS, ...MORE_COINS])}</optgroup><optgroup label="Currencies">${options(MONEY)}</optgroup>`;
    select.value = first;
  }
  let chosen = [from.value, to.value];
  const changed = () => { chosen = [from.value, to.value]; renderCryptoCalculator(); };
  // Choosing what the other side already has swaps the two.
  from.addEventListener('change', ()=>{ if(from.value === to.value) to.value = chosen[0]; changed(); });
  to.addEventListener('change', ()=>{ if(from.value === to.value) from.value = chosen[1]; changed(); });
  $('crypto-calc-swap').addEventListener('click', ()=>{ [from.value, to.value] = [to.value, from.value]; changed(); });
  attachAmountFormatter('crypto-calc-amount');
  $('crypto-calc-amount').addEventListener('input', renderCryptoCalculator);
  renderCryptoCalculator();
}
