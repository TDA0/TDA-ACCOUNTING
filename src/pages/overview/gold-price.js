import { state } from '../../state.js';
import { $, fmtUSD } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { renderGoldFuelCalc } from './gold-fuel-calculator.js';

// ---------- live gold price KPI (Overview stat grid) ----------
// Uses xaus.com's free, no-key, CORS-open XAU/USD spot endpoint.
// Purely informational, like the live exchange-rate KPI above.
let ovGoldTimer = null;
// Gold purity fractions for the karats commonly traded in Lebanon and
// beyond. 24K is (nominally) pure gold; the rest are simple fractions
// of it. k22/k14/k10 exist only for the calculator below — the KPI
// grid above still only shows 24/21/18, the karats actually traded here.
export const GOLD_KARATS = { k24: 1, k22: 22/24, k21: 21/24, k18: 18/24, k14: 14/24, k10: 10/24 };
// Last fetched XAU/USD spot price (per ounce), kept around so the
// calculator card can price gold without re-fetching on every keystroke.
export let lastGoldPriceUSD = null;
function renderGoldCard(price){
  const ozUsdEl = $('gold-oz-usd'), ozLbpEl = $('gold-oz-lbp');
  const statusEl = $('gold-card-status');
  if(!ozUsdEl) return;
  if(!price || price <= 0){
    statusEl.textContent = '⚠️ Couldn\'t fetch — check your connection';
    statusEl.style.color = 'var(--brick)';
    return;
  }
  const ozLbp = price * state.currentExchangeRate;
  ozUsdEl.textContent = fmtUSD(price);
  ozLbpEl.textContent = Math.round(ozLbp).toLocaleString('en-US') + ' LBP';
  const perGramUSD = price / 31.1034768;
  [['k24','24k'], ['k21','21k'], ['k18','18k']].forEach(([key, id])=>{
    const gUSD = perGramUSD * GOLD_KARATS[key];
    const gLBP = gUSD * state.currentExchangeRate;
    const usdEl = $('gold-'+id+'-usd'), lbpEl = $('gold-'+id+'-lbp');
    if(usdEl) usdEl.textContent = fmtUSD(gUSD);
    if(lbpEl) lbpEl.textContent = Math.round(gLBP).toLocaleString('en-US') + ' LBP';
  });
  const now = new Date();
  statusEl.textContent = 'Updated ' + now.toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit'}) + ' · rate 1$ = ' + Math.round(state.currentExchangeRate).toLocaleString('en-US') + ' LBP';
  statusEl.style.color = 'var(--muted)';
}
async function fetchOverviewGoldPrice(){
  const valEl = $('ov-kpi-gold');
  const subEl = $('ov-kpi-gold-sub');
  const btn = $('ov-gold-refresh');
  const btn2 = $('ov-gold-card-refresh');
  if(!valEl || !subEl) return;
  if(btn) btn.classList.add('spinning');
  if(btn2) btn2.classList.add('spinning');
  try{
    const data = await fetchJsonRobust('https://xaus.com/api/v1/spot?currency=USD&unit=oz');
    const price = data && Number(data.spot_usd_oz);
    if(!price || price <= 0) throw new Error('Gold price unavailable');
    lastGoldPriceUSD = price;
    valEl.textContent = fmtUSD(price) + ' / oz';
    const now = new Date();
    // Gold is bought and sold by the gram in Lebanon (not by the ounce),
    // and priced in LBP as often as USD — so the KPI's sub-line converts
    // to both using the same currentExchangeRate the rest of the app
    // uses, purely for reference (never stored or used elsewhere).
    const perGramUSD = price / 31.1034768;
    const perGramLBP = perGramUSD * state.currentExchangeRate;
    subEl.textContent = 'Updated ' + now.toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit'}) +
      (data.stale ? ' (last known)' : '') +
      ' · 1g ≈ ' + fmtUSD(perGramUSD) + ' · ' + Math.round(perGramLBP).toLocaleString('en-US') + ' LBP';
    subEl.style.color = 'var(--muted)';
    renderGoldCard(price);
    renderGoldFuelCalc();
  }catch(e){
    // Fall back to the last successfully fetched price (if any) rather
    // than wiping the KPI/card — a stale-but-real number is more useful
    // than a dash, as long as it's clearly labeled as not fresh.
    if(lastGoldPriceUSD){
      valEl.textContent = fmtUSD(lastGoldPriceUSD) + ' / oz';
      subEl.textContent = '⚠️ Using last known price — ' + ((e && e.message) || "couldn't refresh");
      renderGoldCard(lastGoldPriceUSD);
    } else {
      subEl.textContent = '⚠️ ' + ((e && e.message) || "Couldn't fetch — check your connection");
      renderGoldCard(null);
    }
    subEl.style.color = 'var(--brick)';
    renderGoldFuelCalc();
  }finally{
    if(btn) btn.classList.remove('spinning');
    if(btn2) btn2.classList.remove('spinning');
  }
}
export function initGoldKpi(){
  const btn = $('ov-gold-refresh');
  const btn2 = $('ov-gold-card-refresh');
  if(!btn) return;
  btn.addEventListener('click', (e)=>{ e.stopPropagation(); fetchOverviewGoldPrice(); });
  if(btn2) btn2.addEventListener('click', (e)=>{ e.stopPropagation(); fetchOverviewGoldPrice(); });
  fetchOverviewGoldPrice();
  if(ovGoldTimer) clearInterval(ovGoldTimer);
  ovGoldTimer = setInterval(fetchOverviewGoldPrice, 10 * 60 * 1000);
}
