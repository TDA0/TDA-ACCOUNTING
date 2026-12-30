import { waitOn } from '../../components/loading.js';
import { scrollStyle } from '../../components/motion.js';
import { state } from '../../state.js';
import { keepFresh } from '../../services/keep-fresh.js';
import { store } from '../../services/storage.js';
import { $, fmtUSD, todayISO } from '../../utils/format.js';
import { renderGoldFuelCalc } from './gold-fuel-calculator.js';
import { attachAmountFormatter, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { FUEL_SOURCES, relayed } from './fuel-sources.js';
import { datesAreFine } from '../../utils/input-limits.js';
import { isRealDate } from '../../domain/job-time.js';

// ---------- fuel prices (Lebanon) — Overview KPI + card ----------
// Nobody publishes Lebanese fuel prices as a feed, so public price pages are
// read (fuel-sources.js), by itself, while the page is open.
// What it finds is saved by itself too. The pages can fail or change at any
// time, so prices can always be typed in as well.
const RECHECK_MS = 30 * 60 * 1000;
export let fuelPrices = { octane95: null, octane98: null, diesel: null, gas: null, asOf: null, source: null };
// Cooking gas is priced and saved per 10 kg bottle. Bottles come in other
// sizes too, so the price of one kg is worked out from it.
const BOTTLE_KG = 10;
export const gasPerKg = () => fuelPrices.gas ? fuelPrices.gas / BOTTLE_KG : null;
const FUEL_KEY = 'fuelPricesSetting';
// Which source(s) the person wants the "Check live prices" button (and
// the silent background check) to use — 'auto' tries all three in order; any other value pins it to just that one id. Persisted
// separately from the prices themselves so switching sources doesn't
// touch the last-saved figures.
const FUEL_SOURCE_PREF_KEY = 'fuelSourcePref';
let fuelSourcePref = 'auto';
export const isFuelSource = (id) => id === 'auto' || FUEL_SOURCES.some(s => s.id === id);
export const fuelLookup = () => ({ source: fuelSourcePref });
export async function setFuelLookup({ source }){
  if(source){ await saveFuelSourcePref(source); if($('fuel-source-pref')) $('fuel-source-pref').value = source; }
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
        source: parsed.source === 'auto' ? 'auto' : (parsed.source === 'manual' ? 'manual' : null)
      };
    }
  }catch(e){ /* keep defaults already set */ }
}
// Never blocks showing the prices; a restore checks the answer.
async function saveFuelPricesSetting(){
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
/* What a restore takes from the prices in a backup: the ones missing here. Prices the site
   looked up by itself also give way to a newer list, or to ones typed for the same day.
   Null when there is nothing to take. */
export function fuelToRestore(saved){
  const { asOf: hereAsOf, source: hereSource } = fuelPrices;
  const asOf = isRealDate(saved.asOf) && saved.asOf <= todayISO() ? saved.asOf : null;
  const typed = saved.source === 'manual';
  const newer = hereSource === 'auto' && asOf && hereAsOf && (typed ? asOf >= hereAsOf : asOf > hereAsOf);
  const fill = {};
  for(const fuel of ['octane95', 'octane98', 'diesel', 'gas']){
    const price = Number(saved[fuel]);
    if(price > 0 && price <= MOST_LBP && (newer || !fuelPrices[fuel]) && price !== fuelPrices[fuel]) fill[fuel] = price;
  }
  if(!Object.keys(fill).length) return null;
  // The date and the source belong to the whole list: one missing price must not make newer ones look old.
  if(asOf && (newer || !hereAsOf)) fill.asOf = asOf;
  if((newer || !hereSource) && (typed || saved.source === 'auto')) fill.source = saved.source;
  return fill;
}
/* Answers whether they were saved. Compared again, because live prices may have come in since the preview. */
export async function restoreFuelPrices(saved){
  const fill = fuelToRestore(saved);
  if(!fill) return true;
  const before = fuelPrices;
  fuelPrices = { ...before, ...fill }; // a new object: a check that is running sees that it changed
  if(!(await saveFuelPricesSetting())){ fuelPrices = before; return false; }
  showPrices();
  return true;
}
// Gives up after a while, so a hung relay never leaves the button (or the
// silent background check) stuck.
async function fetchPage(url, timeoutMs, headers = {}){
  try{
    const res = await fetch(url, { headers, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? await res.text() : null;
  }catch{ return null; }
}
// What is read is saved without anyone looking at it, so a page with a broken price
// (more than 100 million LBP) counts as a page that could not be read.
const MOST_LBP = 1e8;
const believable = (found) => [found.octane95, found.octane98, found.diesel, found.gas].every(price => !(price > MOST_LBP));
async function readPrices({ url, parse, direct, timeoutMs = 12000 }){
  const read = (html) => {
    const found = html ? parse(html) : null;
    return found && believable(found) ? found : null;
  };
  return (direct && read(await fetchPage(url, timeoutMs)))
    || read(await fetchPage(relayed(url), timeoutMs, { 'X-Return-Format': 'html' }));
}
// Prices being typed and not saved yet: the silent check leaves them alone.
const typing = new Set();
const showPrice = (id, price) => { if(price && !typing.has(id)) $(id).value = formatAmountValue(String(price)); };
function showPrices(){
  showPrice('fuel-95-lbp', fuelPrices.octane95);
  showPrice('fuel-98-lbp', fuelPrices.octane98);
  showPrice('fuel-diesel-lbp', fuelPrices.diesel);
  if(fuelPrices.gas && !typing.has('fuel-gas-lbp') && !typing.has('fuel-gas-kg-lbp')) showGasPrice(fuelPrices.gas);
  if(!typing.size) $('fuel-asof').value = fuelPrices.asOf || todayISO();
}
// A price list only replaces what is saved when it is as new. By itself, the
// check also leaves typed prices alone until a newer list is out.
function isNewEnough(found, manual){
  if(manual && (fuelSourcePref !== 'auto' || fuelPrices.source !== 'auto')) return true; // asked for by hand
  const saved = fuelPrices.asOf;
  if(!saved || saved > todayISO()) return true; // a mistyped future date must not stop the checks
  if(!found.asOfIso) return false;
  return fuelPrices.source === 'manual' ? found.asOfIso > saved : found.asOfIso >= saved;
}
// manual=true: the button was pressed, so the outcome is always shown.
// manual=false: the check that runs by itself, silent when it fails.
// Answers whether the preferred source could be read.
async function attemptLiveFuelFetch(manual){
  const statusEl = $('fuel-live-status');
  const say = (tone, text) => { statusEl.dataset.tone = tone; statusEl.textContent = text; };
  const before = fuelPrices, pref = fuelSourcePref;
  const sources = pref === 'auto' ? FUEL_SOURCES : FUEL_SOURCES.filter(s => s.id === pref);
  const readable = [];
  let found = null, foundAt = null;
  for(const source of sources){
    if(manual) say('busy', 'Checking ' + source.label + '…');
    const result = await readPrices(source);
    // Saved by hand, or another source chosen, meanwhile: that is what counts.
    if(!manual && (fuelPrices !== before || fuelSourcePref !== pref)) return true;
    if(!result) continue;
    readable.push(source);
    if(isNewEnough(result, manual)){ found = result; foundAt = source; break; }
    // The preferred list is no newer than what was typed: older pages can't be either.
    if(!manual && fuelPrices.source === 'manual' && source === sources[0]) break;
  }
  const preferredRead = readable[0] === sources[0];
  if(manual) typing.clear();
  if(!found){
    if(manual && readable.length) say('good', 'These are already the latest prices');
    else if(manual) say('bad', 'Live check unavailable right now — enter this week\'s prices manually below.');
    return preferredRead;
  }
  const today = todayISO();
  fuelPrices = {
    octane95: found.octane95 || fuelPrices.octane95,
    octane98: found.octane98 || fuelPrices.octane98,
    diesel: found.diesel || fuelPrices.diesel,
    gas: found.gas || fuelPrices.gas,
    asOf: found.asOfIso && found.asOfIso < today ? found.asOfIso : today,
    source: 'auto'
  };
  if(JSON.stringify(fuelPrices) !== JSON.stringify(before)) await saveFuelPricesSetting();
  renderFuelKpis();
  showPrices();
  say('good', 'Updated live from ' + foundAt.label);
  if(manual) toast('Fuel prices updated live');
  return preferredRead;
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
    // Cooking gas is priced per 10kg bottle in Lebanon, not per liter. The
    // price of one kg is under it, for bottles of another size.
    const perKg = gasPerKg(), kgLine = $('ov-kpi-gas-kg');
    kgLine.hidden = !perKg;
    kgLine.textContent = perKg ? Math.round(perKg).toLocaleString('en-US') + ' LBP/kg · ' + fmtUSD(perKg / state.currentExchangeRate) + '/kg' : '';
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
// The two gas fields hold one price: typing in either fills the other.
const amountText = (n) => n > 0 ? formatAmountValue(String(Math.round(n * 100) / 100)) : '';
function showGasPrice(perBottle){
  $('fuel-gas-lbp').value = amountText(perBottle);
  $('fuel-gas-kg-lbp').value = amountText(perBottle / BOTTLE_KG);
}
export function initFuelPricesCard(){
  if(!$('fuel-95-lbp')) return;
  ['fuel-95-lbp', 'fuel-98-lbp', 'fuel-diesel-lbp', 'fuel-gas-lbp', 'fuel-gas-kg-lbp'].forEach(id => attachAmountFormatter(id));
  $('ov-fuel-card').addEventListener('input', (ev)=> typing.add(ev.target.id));
  $('fuel-gas-lbp').addEventListener('input', ()=>{
    $('fuel-gas-kg-lbp').value = amountText(rawAmountNumber($('fuel-gas-lbp').value) / BOTTLE_KG);
  });
  $('fuel-gas-kg-lbp').addEventListener('input', ()=>{
    $('fuel-gas-lbp').value = amountText(rawAmountNumber($('fuel-gas-kg-lbp').value) * BOTTLE_KG);
  });
  showPrices();

  const sourceSelect = $('fuel-source-pref');
  if(sourceSelect){
    sourceSelect.value = fuelSourcePref;
    // The choice shows its prices at once.
    sourceSelect.addEventListener('change', async ()=>{
      await saveFuelSourcePref(sourceSelect.value);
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
      const done = waitOn(liveFetchBtn, 'Checking…');
      await attemptLiveFuelFetch(true);
      done();
    });
  }

  $('fuel-save-btn').addEventListener('click', async ()=>{
    if(!datesAreFine('fuel-asof')) return;
    const n95 = rawAmountNumber($('fuel-95-lbp').value);
    const n98 = rawAmountNumber($('fuel-98-lbp').value);
    const nD = rawAmountNumber($('fuel-diesel-lbp').value);
    const nG = rawAmountNumber($('fuel-gas-lbp').value);
    if(![n95, n98, nD, nG].some(price => price > 0)){
      toast('Enter at least one price', true);
      return;
    }
    if([n95, n98, nD, nG].some(price => price > MOST_LBP)){ toast('That amount is too large', true); return; }
    const before = fuelPrices;
    fuelPrices = {
      octane95: (n95 && n95 > 0) ? n95 : null,
      octane98: (n98 && n98 > 0) ? n98 : null,
      diesel: (nD && nD > 0) ? nD : null,
      gas: (nG && nG > 0) ? nG : null,
      asOf: $('fuel-asof').value || todayISO(),
      source: 'manual'
    };
    const ok = await saveFuelPricesSetting();
    if(ok) typing.clear();
    else fuelPrices = before; // what was typed stays in the form for the next try
    renderFuelKpis();
    const statusEl = $('fuel-save-status');
    statusEl.dataset.tone = ok ? 'good' : 'bad';
    statusEl.textContent = ok ? 'Saved' : 'Could not save';
    toast(ok ? 'Fuel prices saved' : 'Could not save', !ok);
  });

  keepFresh(()=> attemptLiveFuelFetch(false), RECHECK_MS);
}
