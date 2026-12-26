import { state } from '../../state.js';
import { store } from '../../services/storage.js';
import { $, fmtUSD, isoLocal, todayISO } from '../../utils/format.js';
import { renderGoldFuelCalc } from './gold-fuel-calculator.js';
import { attachAmountFormatter, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';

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
// id lets the source-picker select a single one; tried in this order
// under 'auto'. globalpetrolprices.com doesn't split 95/98 octane (just
// "Gasoline") and its LPG figure is priced per liter rather than per the
// 10kg cylinder this app tracks elsewhere, so its parser only fills in
// octane95 + diesel — that's also why it's kept last under 'auto'.
// IPT's page is much heavier (a full corporate site, not a lean price
// page) so it gets a longer per-fetch timeout — the default 8s was
// sometimes too tight for a CORS relay to fetch and return it in time.
const FUEL_SOURCES = [
  { id: 'tfp', url: 'https://www.thefuelprice.com/Flb/en', parse: parseFuelPricesHtmlTFP, label: 'thefuelprice.com' },
  { id: 'ipt', url: 'https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices', parse: parseFuelPricesHtmlIPT, label: 'IPT', timeoutMs: 15000 },
  { id: 'gpp', url: 'https://www.globalpetrolprices.com/Lebanon/', parse: parseFuelPricesHtmlGPP, label: 'globalpetrolprices.com' }
];
// Public, free, no-key CORS relays with no affiliation to this app —
// any of them can disappear, rate-limit, or get blocked by a given
// target site's firewall without notice, so several are tried in turn
// rather than relying on just one or two. IPT's page in particular
// renders its price list through an ASP.NET/AJAX widget rather than
// plain server-rendered HTML, so a relay that only forwards the raw
// response (allorigins/corsproxy/codetabs/thingproxy) can come back
// without the numbers even when the fetch itself "succeeds" — that's
// the main reason IPT looked broken. Jina Reader (r.jina.ai) actually
// renders the page first and returns the visible text, so it's kept
// as a last-resort fallback that can see content the plain relays
// can't; it's ordered after the others since it returns text/markdown
// rather than real HTML tables, so the TFP/GPP parsers (which need a
// real <table>) can't use its output.
const FUEL_PROXIES = [
  { id: 'allorigins', label: 'AllOrigins', build: url => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url) },
  { id: 'corsproxy', label: 'CORSProxy.io', build: url => 'https://corsproxy.io/?url=' + encodeURIComponent(url) },
  { id: 'codetabs', label: 'CodeTabs', build: url => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(url) },
  { id: 'thingproxy', label: 'ThingProxy', build: url => 'https://thingproxy.freeboard.io/fetch/' + url },
  { id: 'jina', label: 'Jina Reader (renders JS)', build: url => 'https://r.jina.ai/' + url }
];
// Which relay(s) to use — 'auto' tries all five in the order above;
// any other value pins it to just that one, same pattern as the
// per-source preference below. Persisted separately.
const FUEL_PROXY_PREF_KEY = 'fuelProxyPref';
let fuelProxyPref = 'auto';
export async function loadFuelProxyPref(){
  try{
    const res = await store.get(FUEL_PROXY_PREF_KEY);
    const val = res && res.value;
    fuelProxyPref = (val === 'auto' || FUEL_PROXIES.some(p => p.id === val)) ? val : 'auto';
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
export async function saveFuelPricesSetting(){
  try{ await store.set(FUEL_KEY, JSON.stringify(fuelPrices)); }catch(e){ /* best-effort only */ }
}
export async function loadFuelSourcePref(){
  try{
    const res = await store.get(FUEL_SOURCE_PREF_KEY);
    const val = res && res.value;
    fuelSourcePref = (val === 'auto' || FUEL_SOURCES.some(s => s.id === val)) ? val : 'auto';
  }catch(e){ /* keep default 'auto' */ }
}
async function saveFuelSourcePref(val){
  fuelSourcePref = val;
  try{ await store.set(FUEL_SOURCE_PREF_KEY, val); }catch(e){ /* best-effort only */ }
}
// Scans every table row in the fetched page for a recognizable label
// ("Gasoline 95", "Diesel", "L.P.G", ...) and pulls the first number out
// of that row, rather than depending on specific CSS classes or column
// positions — the same row-by-label approach survives minor redesigns of
// the source page that a fixed selector wouldn't.
function parseFuelPricesHtmlTFP(html){
  try{
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const rows = Array.from(doc.querySelectorAll('table tr'));
    if(!rows.length) return null;
    const numFromText = (txt)=>{
      const m = txt.replace(/\u00A0/g, ' ').match(/[\d][\d,]*(?:\.\d+)?/);
      return m ? parseFloat(m[0].replace(/,/g, '')) : null;
    };
    const result = {};
    rows.forEach(row=>{
      const text = row.textContent.replace(/\s+/g, ' ').trim();
      if(!text) return;
      const lower = text.toLowerCase();
      // Lebanon quotes gasoline/diesel per 20L gallon on this source —
      // divide down to a per-liter figure, which is the unit this app
      // stores and displays everywhere else. LPG is priced per cylinder
      // already, matching this app's per-bottle unit, so no conversion.
      const perLiter = /gallon/.test(lower) ? 20 : 1;
      if(/gasoline\s*95|octane\s*95|95\s*octane/.test(lower) && result.octane95 == null){
        const n = numFromText(text); if(n) result.octane95 = n / perLiter;
      } else if(/gasoline\s*98|octane\s*98|98\s*octane/.test(lower) && result.octane98 == null){
        const n = numFromText(text); if(n) result.octane98 = n / perLiter;
      } else if(/diesel/.test(lower) && result.diesel == null){
        const n = numFromText(text); if(n) result.diesel = n / perLiter;
      } else if(/l\.?p\.?g|cooking gas/.test(lower) && result.gas == null){
        const n = numFromText(text); if(n) result.gas = n;
      }
    });
    const bodyText = (doc.body ? doc.body.textContent : html).replace(/\s+/g, ' ');
    const dateMatch = bodyText.match(/Updated\s+([A-Za-z]+,\s*[A-Za-z]+\s+\d{1,2},\s*\d{4})/);
    let asOfIso = null;
    if(dateMatch){
      const d = new Date(dateMatch[1]);
      if(!isNaN(d.getTime())) asOfIso = isoLocal(d);
    }
    if(result.octane95 == null && result.octane98 == null && result.diesel == null && result.gas == null) return null;
    return { octane95: result.octane95 || null, octane98: result.octane98 || null, diesel: result.diesel || null, gas: result.gas || null, asOfIso };
  }catch(e){ return null; }
}
// Fallback source. Table rows look like:
// "Gasoline prices | 09.02.2026 | 69550 | 0.706" (label, date, LBP, USD).
// Only one gasoline grade is listed (treated as 95 octane) and LPG here
// is priced per liter, not per the 10kg cylinder this app uses elsewhere
// — so gas/octane98 are deliberately left null rather than guessed at.
function parseFuelPricesHtmlGPP(html){
  try{
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const rows = Array.from(doc.querySelectorAll('table tr'));
    if(!rows.length) return null;
    const numFromText = (txt)=>{
      const m = txt.replace(/\u00A0/g, ' ').match(/[\d][\d,]*(?:\.\d+)?/);
      return m ? parseFloat(m[0].replace(/,/g, '')) : null;
    };
    const result = {};
    let dateStr = null;
    rows.forEach(row=>{
      const cells = Array.from(row.querySelectorAll('td,th')).map(c => c.textContent.replace(/\s+/g, ' ').trim());
      if(cells.length < 3) return;
      const label = cells[0].toLowerCase();
      if(/gasoline/.test(label) && result.octane95 == null){
        if(cells[1] && !dateStr) dateStr = cells[1];
        const n = numFromText(cells[2]); if(n) result.octane95 = n;
      } else if(/diesel/.test(label) && result.diesel == null){
        const n = numFromText(cells[2]); if(n) result.diesel = n;
      }
    });
    let asOfIso = null;
    if(dateStr){
      const m = dateStr.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
      if(m) asOfIso = m[3] + '-' + m[1].padStart(2,'0') + '-' + m[2].padStart(2,'0');
    }
    if(result.octane95 == null && result.diesel == null) return null;
    return { octane95: result.octane95 || null, octane98: null, diesel: result.diesel || null, gas: null, asOfIso };
  }catch(e){ return null; }
}
// IPT (a real Lebanese fuel distributor) publishes weekly prices as a
// short "UNL 95 / UNL 98 / Diesel / Gas (LPG)" list rendered straight
// into the page (not behind the ASP.NET postback widgets around it), so
// this scans the plain text for those labels instead of depending on
// the page's table/DOM structure, which is heavy and could shift.
// Gasoline/diesel are quoted per 20L gallon like thefuelprice.com — this
// divides down to per-liter. LPG is already per 10kg cylinder, this
// app's unit, so no conversion.
function parseFuelPricesHtmlIPT(html){
  try{
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const bodyText = (doc.body ? doc.body.textContent : html).replace(/\s+/g, ' ');
    const numAfter = (re)=>{
      const m = bodyText.match(re);
      if(!m) return null;
      const n = parseFloat(m[1].replace(/,/g, ''));
      return (isFinite(n) && n > 0) ? n : null;
    };
    // The trailing "L.L." (Lebanese Lira) unit is matched loosely and
    // optionally — IPT has dropped or reworded it before, and a plain-
    // text render (e.g. via a JS-rendering reader proxy) can lose the
    // markup that normally surrounds it, so requiring it exactly would
    // throw away an otherwise-good number.
    const raw95 = numAfter(/UNL\s*95[^\d]{0,20}([\d,]+(?:\.\d+)?)(?:\s*L\.?\s*L\.?)?/i);
    const raw98 = numAfter(/UNL\s*98[^\d]{0,20}([\d,]+(?:\.\d+)?)(?:\s*L\.?\s*L\.?)?/i);
    const rawDiesel = numAfter(/Diesel[^\d]{0,20}([\d,]+(?:\.\d+)?)(?:\s*L\.?\s*L\.?)?/i);
    const rawGas = numAfter(/Gas\s*\(\s*LPG\s*\)[^\d]{0,20}([\d,]+(?:\.\d+)?)(?:\s*L\.?\s*L\.?)?/i);
    const octane95 = raw95 ? raw95 / 20 : null;
    const octane98 = raw98 ? raw98 / 20 : null;
    const diesel = rawDiesel ? rawDiesel / 20 : null;
    const gas = rawGas || null;
    let asOfIso = null;
    // Header reads e.g. "Weekly Fuel Prices 01 / 09 / 2026" in DD/MM/YYYY.
    const dateMatch = bodyText.match(/Weekly Fuel Prices\**\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})/i);
    if(dateMatch){
      asOfIso = dateMatch[3] + '-' + dateMatch[2].padStart(2,'0') + '-' + dateMatch[1].padStart(2,'0');
    }
    if(octane95 == null && octane98 == null && diesel == null && gas == null) return null;
    return { octane95, octane98, diesel, gas, asOfIso };
  }catch(e){ return null; }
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
    if(manual && statusEl){ statusEl.style.color = 'var(--muted)'; statusEl.textContent = '🔄 Checking ' + source.label + '…'; }
    const html = await fetchFuelPricesHtml(source.url, source.timeoutMs);
    const result = html ? source.parse(html) : null;
    if(result){ parsed = result; usedLabel = source.label; break; }
  }
  if(!parsed){
    await saveFuelPricesSetting();
    if(manual && statusEl){ statusEl.style.color = 'var(--brick)'; statusEl.textContent = '⚠️ Live check unavailable right now — enter this week\'s prices manually below.'; }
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
  if(statusEl){ statusEl.style.color = 'var(--green-ok)'; statusEl.textContent = '✅ Updated live from ' + usedLabel; }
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
  const sourceTag = fuelPrices.source === 'auto' ? ' · 🔄 live' : (fuelPrices.source === 'manual' ? ' · typed' : '');
  if(fuelPrices.octane95){
    v95.textContent = Math.round(fuelPrices.octane95).toLocaleString('en-US') + ' LBP/L';
    s95.textContent = '≈ ' + fmtUSD(fuelPrices.octane95 / state.currentExchangeRate) + '/L' + (asOfLabel ? ' · ' + asOfLabel : '') + sourceTag;
  } else {
    v95.textContent = '—';
    s95.textContent = 'Set your price ↓';
  }
  if(v98 && s98){
    if(fuelPrices.octane98){
      v98.textContent = Math.round(fuelPrices.octane98).toLocaleString('en-US') + ' LBP/L';
      s98.textContent = '≈ ' + fmtUSD(fuelPrices.octane98 / state.currentExchangeRate) + '/L' + (asOfLabel ? ' · ' + asOfLabel : '') + sourceTag;
    } else {
      v98.textContent = '—';
      s98.textContent = 'Set your price ↓';
    }
  }
  if(fuelPrices.diesel){
    vD.textContent = Math.round(fuelPrices.diesel).toLocaleString('en-US') + ' LBP/L';
    sD.textContent = '≈ ' + fmtUSD(fuelPrices.diesel / state.currentExchangeRate) + '/L' + (asOfLabel ? ' · ' + asOfLabel : '') + sourceTag;
  } else {
    vD.textContent = '—';
    sD.textContent = 'Set your price ↓';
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
      sG.textContent = 'Set your price ↓';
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
    $('ov-fuel-card').scrollIntoView({behavior:'smooth', block:'center'});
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
      liveFetchBtn.textContent = '🔄 Checking…';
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
    statusEl.style.color = 'var(--green-ok)';
    statusEl.textContent = '✅ Saved';
    toast('Fuel prices saved');
  });

  // One quiet, best-effort background check per day — never shown as an
  // error if it fails, since the manual form above is already right
  // there and fully usable either way.
  attemptLiveFuelFetch(false);
}
