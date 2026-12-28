import { waitOn } from '../../components/loading.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $, fmtUSD } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';

// ---------- cryptocurrency prices (Overview) ----------
// Coinbase's public price list: free, no key, open to browsers, and one
// request holds every coin. For information only; nothing here is stored.
const PRICES_URL = 'https://api.coinbase.com/v2/exchange-rates?currency=USD';
const COINS = [
  { code: 'BTC', name: 'Bitcoin', icon: 'bitcoin' },
  { code: 'ETH', name: 'Ethereum', icon: 'ethereum' },
  { code: 'USDT', name: 'Tether', icon: 'tether' },
  { code: 'BNB', name: 'BNB', icon: 'bnb' },
  { code: 'SOL', name: 'Solana', icon: 'solana' },
  { code: 'XRP', name: 'XRP', icon: 'xrp' },
];
const REFRESH_MS = 10 * 60 * 1000;
// The last good prices in USD, by code. They stay on screen when a refresh fails.
let prices = null;
let updatedAt = null;

// The list says how much of a coin one dollar buys; the price is the inverse.
function readPrices(data){
  const rates = data?.data?.rates || {};
  const found = {};
  for(const { code } of COINS){
    const price = 1 / Number(rates[code]);
    if(Number.isFinite(price) && price > 0) found[code] = price;
  }
  if(!Object.keys(found).length) throw new Error('Crypto prices unavailable');
  return found;
}
// Cents say too little about a coin worth a few dollars, or one meant to stay at $1.
const fourDecimals = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const priceText = (usd) => usd < 10 ? '$' + fourDecimals.format(usd) : fmtUSD(usd);

// Also drawn with the rest of Overview, so a new exchange rate shows at once.
export function renderCryptoRates(){
  if(!prices) return;
  for(const { code } of COINS){
    const usd = prices[code];
    $('ov-crypto-' + code).textContent = usd ? priceText(usd) : '—';
    $('ov-crypto-' + code + '-lbp').textContent = usd ? '≈ ' + Math.round(usd * state.currentExchangeRate).toLocaleString('en-US') + ' LBP' : 'Price unavailable';
  }
}
async function fetchCryptoRates(){
  const status = $('ov-crypto-status');
  const done = waitOn($('ov-crypto-refresh'));
  try{
    prices = readPrices(await fetchJsonRobust(PRICES_URL));
    updatedAt = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    renderCryptoRates();
    status.textContent = 'Updated ' + updatedAt;
    status.dataset.tone = 'muted';
  }catch(e){
    status.textContent = prices ? `Couldn't refresh. Prices from ${updatedAt}` : "Couldn't fetch — check your connection";
    status.dataset.tone = 'bad';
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
  fetchCryptoRates();
  setInterval(fetchCryptoRates, REFRESH_MS);
}
