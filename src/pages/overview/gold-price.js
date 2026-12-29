import { waitOn } from '../../components/loading.js';
import { renew } from '../../components/motion.js';
import { state } from '../../state.js';
import { $, fmtUSD } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { keepFresh } from '../../services/keep-fresh.js';
import { renderGoldFuelCalc } from './gold-fuel-calculator.js';

// ---------- live gold price KPI (Overview stat grid) ----------
// Uses xaus.com's free, no-key, CORS-open XAU/USD spot endpoint.
// Purely informational, like the live exchange-rate KPI above.
// Gold purity fractions for the karats commonly traded in Lebanon and
// beyond. 24K is (nominally) pure gold; the rest are simple fractions
// of it. k22/k14/k10 exist only for the calculator below — the KPI
// grid above still only shows 24/21/18, the karats actually traded here.
export const GOLD_KARATS = { k24: 1, k22: 22/24, k21: 21/24, k18: 18/24, k14: 14/24, k10: 10/24 };
// Last fetched XAU/USD spot price (per ounce), kept around so the
// calculator card can price gold without re-fetching on every keystroke.
export let lastGoldPriceUSD = null;
let updatedAt = '', isOld = false, failed = false; // when that price was read, and how the last check went

/* Also drawn with the rest of Overview, so a new exchange rate shows at once. */
export function renderGoldPrices(){
  const show = (id, text) => renew($(id), text);
  const say = (id, text) => { $(id).textContent = text; $(id).dataset.tone = failed ? 'bad' : 'muted'; };
  if(!lastGoldPriceUSD){
    if(failed) for(const id of ['ov-kpi-gold-sub', 'gold-card-status']) say(id, 'Couldn\'t fetch — check your connection');
    return;
  }
  const inLBP = (usd) => Math.round(usd * state.currentExchangeRate).toLocaleString('en-US') + ' LBP';
  // Gold is bought and sold by the gram in Lebanon (not by the ounce), and priced in LBP
  // as often as USD. Both use the exchange rate of the rest of the app, only for reference.
  const perGram = lastGoldPriceUSD / 31.1034768;
  show('ov-kpi-gold', fmtUSD(lastGoldPriceUSD) + ' / oz');
  show('gold-oz-usd', fmtUSD(lastGoldPriceUSD));
  show('gold-oz-lbp', inLBP(lastGoldPriceUSD));
  for(const karat of [24, 21, 18]){
    show(`gold-${karat}k-usd`, fmtUSD(perGram * GOLD_KARATS['k' + karat]));
    show(`gold-${karat}k-lbp`, inLBP(perGram * GOLD_KARATS['k' + karat]));
  }
  // An older price is still useful, as long as it says how old it is.
  const when = failed ? 'Using last known price — ' + updatedAt : 'Updated ' + updatedAt + (isOld ? ' (last known)' : '');
  say('ov-kpi-gold-sub', `${when} · 1g ≈ ${fmtUSD(perGram)} · ${inLBP(perGram)}`);
  say('gold-card-status', `${when} · rate 1$ = ${inLBP(1)}`);
}
async function fetchOverviewGoldPrice(){
  const done = ['ov-gold-refresh', 'ov-gold-card-refresh'].map(id => waitOn($(id)));
  try{
    const data = await fetchJsonRobust('https://xaus.com/api/v1/spot?currency=USD&unit=oz');
    const price = Number(data?.spot_usd_oz);
    if(!(price > 0)) throw new Error('Gold price unavailable');
    lastGoldPriceUSD = price;
    updatedAt = new Date().toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit'});
    isOld = !!data.stale;
    failed = false;
  }catch{
    failed = true;
  }
  renderGoldPrices();
  renderGoldFuelCalc();
  done.forEach(end => end());
  return !failed;
}
export function initGoldKpi(){
  const btn = $('ov-gold-refresh');
  const btn2 = $('ov-gold-card-refresh');
  if(!btn) return;
  btn.addEventListener('click', (e)=>{ e.stopPropagation(); fetchOverviewGoldPrice(); });
  if(btn2) btn2.addEventListener('click', (e)=>{ e.stopPropagation(); fetchOverviewGoldPrice(); });
  keepFresh(fetchOverviewGoldPrice, 10 * 60 * 1000);
}
