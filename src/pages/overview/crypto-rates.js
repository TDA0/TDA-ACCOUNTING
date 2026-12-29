import { waitOn } from '../../components/loading.js';
import { renew } from '../../components/motion.js';
import { keepFresh } from '../../services/keep-fresh.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $, fmtUSD } from '../../utils/format.js';
import { COINS, loadPrices, priceInUSD } from './crypto-prices.js';
import { renderCryptoCalculator } from './crypto-calculator.js';

// ---------- cryptocurrency prices (Overview) ----------
const REFRESH_MS = 2 * 60 * 1000;
let updatedAt = null;

// Cents say too little about a coin worth a few dollars, or one meant to stay at $1.
const fourDecimals = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const priceText = (usd) => usd < 10 ? '$' + fourDecimals.format(usd) : fmtUSD(usd);

// Also drawn with the rest of Overview, so a new exchange rate shows at once.
export function renderCryptoRates(){
  renderCryptoCalculator();
  if(!updatedAt) return;
  for(const { code } of COINS){
    const usd = priceInUSD(code);
    renew($('ov-crypto-' + code), usd ? priceText(usd) : '—');
    renew($('ov-crypto-' + code + '-lbp'), usd ? '≈ ' + Math.round(usd * state.currentExchangeRate).toLocaleString('en-US') + ' LBP' : 'Price unavailable');
  }
}
async function fetchCryptoRates(){
  const status = $('ov-crypto-status');
  const done = waitOn($('ov-crypto-refresh'));
  try{
    await loadPrices();
    updatedAt = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    renderCryptoRates();
    status.textContent = 'Updated ' + updatedAt;
    status.dataset.tone = 'muted';
    return true;
  }catch(e){
    status.textContent = updatedAt ? `Couldn't refresh. Prices from ${updatedAt}` : "Couldn't fetch — check your connection";
    status.dataset.tone = 'bad';
    return false;
  }finally{
    done();
  }
}
export function initCryptoRates(){
  $('ov-crypto-grid').innerHTML = COINS.map(({ code, name, icon: picture }) => `<div class="stat-box live">
    <div class="lbl">
      <span class="live-icon">${icon(picture)}</span>
      <span class="live-name">${name === code ? '' : `<span>${name}</span> `}<span class="${name === code ? '' : 'crypto-code'}" translate="no">${code}</span></span>
    </div>
    <div class="val" id="ov-crypto-${code}">—</div>
    <div class="sub" id="ov-crypto-${code}-lbp">—</div>
  </div>`).join('');
  $('ov-crypto-refresh').addEventListener('click', fetchCryptoRates);
  keepFresh(fetchCryptoRates, REFRESH_MS);
}
