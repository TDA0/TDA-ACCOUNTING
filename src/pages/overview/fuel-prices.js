import { scrollStyle } from '../../components/motion.js';
import { state } from '../../state.js';
import { store } from '../../services/storage.js';
import { $, fmtUSD, todayISO } from '../../utils/format.js';
import { renderGoldFuelCalc } from './gold-fuel-calculator.js';
import { attachAmountFormatter, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { FUEL_PROXIES, FUEL_SOURCES } from './fuel-sources.js';

// ---------- fuel prices (Lebanon) — Overview KPI + card ----------
// There is no free, no-key, CORS-open *API* for Lebanese fuel prices (the
// Ministry of Energy & Water publishes a weekly list, not an API) — so
// "live" here means a best-effort automatic check against public price
// pages through a CORS relay, parsed defensively by scanning for
// recognizable labels rather than relying on exact markup. Three
// independent sources are tried in order (thefuelprice.com, then IPT —
// a real Lebanese fuel distributor — then globalpetrolprices.com) since
// any one of them can go down, change its layout, or get blocked by the
// relay at any time — none of that is under this app's control — so it
// always falls back to the same manual entry that used to be the only
// option, and never blocks on the network.
export let fuelPrices = { octane95: null, octane98: null, diesel: null, gas: null, asOf: null, source: null, lastAutoFetchAttempt: null };
const FUEL_KEY = 'fuelPricesSetting';
// Which source(s) the person wants the "Check live prices" button (and
// the silent daily background check) to use — 'auto' tries all three in
// order below; any other value pins it to just that one id. Persisted
// separately from the prices themselves so switching sources doesn't
// touch the last-saved figures.
const FUEL_SOURCE_PREF_KEY = 'fuelSourcePref';
let fuelSourcePref = 'auto';
// Which relay(s) to use — 'auto' tries all five in the order above;
// any other value pins it to just that one, same pattern as the
// per-source preference below. Persisted separately.
const FUEL_PROXY_PREF_KEY = 'fuelProxyPref';
let fuelProxyPref = 'auto';
export const isFuelProxy = (id) => id === 'auto' || FUEL_PROXIES.some(p => p.id === id);
export const isFuelSource = (id) => id === 'auto' || FUEL_SOURCES.some(s => s.id === id);
export const fuelLookup = () => ({ source: fuelSourcePref, proxy: fuelProxyPref });
export async function setFuelLookup({ source, proxy }){
  if(source){ await saveFuelSourcePref(source); if($('fuel-source-pref')) $('fuel-source-pref').value = source; }
  if(proxy){ await saveFuelProxyPref(proxy); if($('fuel-proxy-pref')) $('fuel-proxy-pref').value = proxy; }
}
export async function loadFuelProxyPref(){
  try{
    const res = await store.get(FUEL_PROXY_PREF_KEY);
    const val = res && res.value;
    fuelProxyPref = isFuelProxy(val) ? val : 'auto';
  }catch(e){ /* keep default 'auto' */ }
}
async function saveFuelProxyPref(val){
  fuelProxyPref = val;
  try{ await store.set(FUEL_PROXY_PREF_KEY, val); }catch(e){ /* best-effort only */ }
}
export async function loadFuelPricesSetting(){
  try{
    const res = await store.get(FUEL_KEY);
    if(res && res.value){
      const parsed = JSON.parse(res.value);
      fuelPrices = {
        octane95: Number(parsed.octane95) > 0 ? Number(parsed.octane95) : null,
        octane98: Number(parsed.octane98) > 0 ? Number(parsed.octane98) : null,
        diesel: Number(parsed.diesel) > 0 ? Number(parsed.diesel) : null,
        gas: Number(parsed.gas) > 0 ? Number(parsed.gas) : null,
        asOf: parsed.asOf || null,
        source: parsed.source === 'auto' ? 'auto' : (parsed.source === 'manual' ? 'manual' : null),
        lastAutoFetchAttempt: parsed.lastAutoFetchAttempt || null
      };
    }
  }catch(e){ /* keep defaults already set */ }
}
// Never blocks showing the prices; a restore checks the answer.
export async function saveFuelPricesSetting(){
  try{ return !!(await store.set(FUEL_KEY, JSON.stringify(fuelPrices))); }catch(e){ return false; }
}
export async function loadFuelSourcePref(){
  try{
    const res = await store.get(FUEL_SOURCE_PREF_KEY);
    const val = res && res.value;
    fuelSourcePref = isFuelSource(val) ? val : 'auto';
  }catch(e){ /* keep default 'auto' */ }
}
async function saveFuelSourcePref(val){
  fuelSourcePref = val;
  try{ await store.set(FUEL_SOURCE_PREF_KEY, val); }catch(e){ /* best-effort only */ }
}
// Tries each proxy in turn with a short timeout so a hung or blocked relay
// never leaves the button (or the silent background check) stuck.
// timeoutMs lets a heavier source (e.g. IPT's full corporate site) get
// more time per proxy attempt than the 8s default.
async function fetchFuelPricesHtml(sourceUrl, timeoutMs){
  const proxiesToTry = fuelProxyPref === 'auto' ? FUEL_PROXIES : FUEL_PROXIES.filter(p => p.id === fuelProxyPref);
  for(const proxy of proxiesToTry){
    try{
      const controller = new AbortController();
      const timer = setTimeout(()=> controller.abort(), timeoutMs || 8000);
      const res = await fetch(proxy.build(sourceUrl), { signal: controller.signal });
      clearTimeout(timer);
      if(res.ok){
        const html = await res.text();
        if(html && html.length > 200) return html;
      }
    }catch(e){ /* try next proxy */ }
  }
  return null;
}
// manual=true means the person pressed the button and wants visible
// feedback either way; manual=false is the silent once-a-day background
// attempt made at startup, which never shows an error — a failed silent
// attempt just leaves the manual form exactly as it already was.
async function attemptLiveFuelFetch(manual){
  const statusEl = $('fuel-live-status');
  if(!manual && fuelPrices.lastAutoFetchAttempt === todayISO()) return false;
  fuelPrices.lastAutoFetchAttempt = todayISO();
  // 'auto' walks the full list in order; a pinned choice tries only that
  // one source (no fallback to the others) since the person picked it
  // deliberately.
  const sourcesToTry = fuelSourcePref === 'auto' ? FUEL_SOURCES : FUEL_SOURCES.filter(s => s.id === fuelSourcePref);
  let parsed = null, usedLabel = null;
  for(const source of sourcesToTry){
    if(manual && statusEl){ statusEl.dataset.tone = 'muted'; statusEl.textContent = 'Checking ' + source.label + '…'; }
    const html = await fetchFuelPricesHtml(source.url, source.timeoutMs);
    const result = html ? source.parse(html) : null;
    if(result){ parsed = result; usedLabel = source.label; break; }
  }
  if(!parsed){
    await saveFuelPricesSetting();
    if(manual && statusEl){ statusEl.dataset.tone = 'bad'; statusEl.textContent = 'Live check unavailable right now — enter this week\'s prices manually below.'; }
    return false;
  }
  fuelPrices = {
    octane95: parsed.octane95 || fuelPrices.octane95,
    octane98: parsed.octane98 || fuelPrices.octane98,
    diesel: parsed.diesel || fuelPrices.diesel,
    gas: parsed.gas || fuelPrices.gas,
    asOf: parsed.asOfIso || todayISO(),
    source: 'auto',
    lastAutoFetchAttempt: fuelPrices.lastAutoFetchAttempt
  };
  await saveFuelPricesSetting();
  renderFuelKpis();
  if($('fuel-95-lbp')){
    if(fuelPrices.octane95) $('fuel-95-lbp').value = formatAmountValue(String(fuelPrices.octane95));
    if(fuelPrices.octane98) $('fuel-98-lbp').value = formatAmountValue(String(fuelPrices.octane98));
    if(fuelPrices.diesel) $('fuel-diesel-lbp').value = formatAmountValue(String(fuelPrices.diesel));
    if(fuelPrices.gas) $('fuel-gas-lbp').value = formatAmountValue(String(fuelPrices.gas));
    $('fuel-asof').value = fuelPrices.asOf;
  }
  if(statusEl){ statusEl.dataset.tone = 'good'; statusEl.textContent = 'Updated live from ' + usedLabel; }
  if(manual) toast('Fuel prices updated live');
  return true;
}
export function renderFuelKpis(){
  const v95 = $('ov-kpi-fuel95'), s95 = $('ov-kpi-fuel95-sub');
  const v98 = $('ov-kpi-fuel98'), s98 = $('ov-kpi-fuel98-sub');
  const vD = $('ov-kpi-fueldiesel'), sD = $('ov-kpi-fueldiesel-sub');
  if(!v95 || !vD) return;
  const asOfLabel = fuelPrices.asOf
    ? 'as of ' + new Date(fuelPrices.asOf + 'T00:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'})
    : '';
  const sourceTag = fuelPrices.source === 'auto' ? ' · live' : (fuelPrices.source === 'manual' ? ' · typed' : '');
  if(fuelPrices.octane95){
    v95.textContent = Math.round(fuelPrices.octane95).toLocaleString('en-US') + ' LBP/L';
    s95.textContent = '≈ ' + fmtUSD(fuelPrices.octane95 / state.currentExchangeRate) + '/L' + (asOfLabel ? ' · ' + asOfLabel : '') + sourceTag;
  } else {
    v95.textContent = '—';
    s95.textContent = 'Set your price';
  }
  if(v98 && s98){
    if(fuelPrices.octane98){
      v98.textContent = Math.round(fuelPrices.octane98).toLocaleString('en-US') + ' LBP/L';
      s98.textContent = '≈ ' + fmtUSD(fuelPrices.octane98 / state.currentExchangeRate) + '/L' + (asOfLabel ? ' · ' + asOfLabel : '') + sourceTag;
    } else {
      v98.textContent = '—';
      s98.textContent = 'Set your price';
    }
  }
  if(fuelPrices.diesel){
    vD.textContent = Math.round(fuelPrices.diesel).toLocaleString('en-US') + ' LBP/L';
    sD.textContent = '≈ ' + fmtUSD(fuelPrices.diesel / state.currentExchangeRate) + '/L' + (asOfLabel ? ' · ' + asOfLabel : '') + sourceTag;
  } else {
    vD.textContent = '—';
    sD.textContent = 'Set your price';
  }
  const vG = $('ov-kpi-gas'), sG = $('ov-kpi-gas-sub');
  if(vG && sG){
    // Cooking gas is priced per 10kg bottle in Lebanon, not per liter —
    // shown and used that way everywhere, including the calculator card.
    if(fuelPrices.gas){
      vG.textContent = Math.round(fuelPrices.gas).toLocaleString('en-US') + ' LBP/bottle';
      sG.textContent = '≈ ' + fmtUSD(fuelPrices.gas / state.currentExchangeRate) + '/bottle' + (asOfLabel ? ' · ' + asOfLabel : '') + sourceTag;
    } else {
      vG.textContent = '—';
      sG.textContent = 'Set your price';
    }
  }
  renderGoldFuelCalc();
}
export function initFuelPricesCard(){
  if(!$('fuel-95-lbp')) return;
  attachAmountFormatter('fuel-95-lbp');
  attachAmountFormatter('fuel-98-lbp');
  attachAmountFormatter('fuel-diesel-lbp');
  attachAmountFormatter('fuel-gas-lbp');
  if(fuelPrices.octane95) $('fuel-95-lbp').value = formatAmountValue(String(fuelPrices.octane95));
  if(fuelPrices.octane98) $('fuel-98-lbp').value = formatAmountValue(String(fuelPrices.octane98));
  if(fuelPrices.diesel) $('fuel-diesel-lbp').value = formatAmountValue(String(fuelPrices.diesel));
  if(fuelPrices.gas) $('fuel-gas-lbp').value = formatAmountValue(String(fuelPrices.gas));
  $('fuel-asof').value = fuelPrices.asOf || todayISO();

  const sourceSelect = $('fuel-source-pref');
  if(sourceSelect){
    sourceSelect.value = fuelSourcePref;
    // Re-check right away with the newly chosen default rather than
    // waiting for tomorrow's silent background check — otherwise
    // picking a new default wouldn't visibly do anything until the
    // next day (or until the person happened to hit "Check live
    // prices" themselves).
    sourceSelect.addEventListener('change', async ()=>{
      await saveFuelSourcePref(sourceSelect.value);
      await attemptLiveFuelFetch(true);
    });
  }
  const proxySelect = $('fuel-proxy-pref');
  if(proxySelect){
    proxySelect.value = fuelProxyPref;
    proxySelect.addEventListener('change', async ()=>{
      await saveFuelProxyPref(proxySelect.value);
      await attemptLiveFuelFetch(true);
    });
  }

  const jumpToCard = ()=>{
    $('ov-fuel-card').scrollIntoView({behavior:scrollStyle(), block:'center'});
    $('fuel-95-lbp').focus();
  };
  const btn95 = $('ov-fuel95-edit'); if(btn95) btn95.addEventListener('click', (e)=>{ e.stopPropagation(); jumpToCard(); });
  const btn98 = $('ov-fuel98-edit'); if(btn98) btn98.addEventListener('click', (e)=>{ e.stopPropagation(); jumpToCard(); });
  const btnD = $('ov-fueldiesel-edit'); if(btnD) btnD.addEventListener('click', (e)=>{ e.stopPropagation(); jumpToCard(); });
  const btnG = $('ov-gas-edit'); if(btnG) btnG.addEventListener('click', (e)=>{ e.stopPropagation(); jumpToCard(); });

  const liveFetchBtn = $('fuel-live-fetch-btn');
  if(liveFetchBtn){
    liveFetchBtn.addEventListener('click', async ()=>{
      liveFetchBtn.disabled = true;
      const original = liveFetchBtn.textContent;
      liveFetchBtn.textContent = 'Checking…';
      await attemptLiveFuelFetch(true);
      liveFetchBtn.disabled = false;
      liveFetchBtn.textContent = original;
    });
  }

  $('fuel-save-btn').addEventListener('click', async ()=>{
    const n95 = rawAmountNumber($('fuel-95-lbp').value);
    const n98 = rawAmountNumber($('fuel-98-lbp').value);
    const nD = rawAmountNumber($('fuel-diesel-lbp').value);
    const nG = rawAmountNumber($('fuel-gas-lbp').value);
    if((!n95 || n95 <= 0) && (!n98 || n98 <= 0) && (!nD || nD <= 0)){
      toast('Enter at least a 95/98 Octane or Diesel price', true);
      return;
    }
    fuelPrices = {
      octane95: (n95 && n95 > 0) ? n95 : null,
      octane98: (n98 && n98 > 0) ? n98 : null,
      diesel: (nD && nD > 0) ? nD : null,
      gas: (nG && nG > 0) ? nG : null,
      asOf: $('fuel-asof').value || todayISO(),
      source: 'manual',
      lastAutoFetchAttempt: fuelPrices.lastAutoFetchAttempt
    };
    await saveFuelPricesSetting();
    renderFuelKpis();
    const statusEl = $('fuel-save-status');
    statusEl.dataset.tone = 'good';
    statusEl.textContent = 'Saved';
    toast('Fuel prices saved');
  });

  // One quiet, best-effort background check per day — never shown as an
  // error if it fails, since the manual form above is already right
  // there and fully usable either way.
  attemptLiveFuelFetch(false);
}
