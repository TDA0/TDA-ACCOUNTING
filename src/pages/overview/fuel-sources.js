// Public pages with Lebanese fuel prices, the relays that fetch them, and how each page is read.
import { isoLocal } from '../../utils/format.js';

// id lets the source-picker select a single one; tried in this order
// under 'auto'. globalpetrolprices.com doesn't split 95/98 octane (just
// "Gasoline") and its LPG figure is priced per liter rather than per the
// 10kg cylinder this app tracks elsewhere, so its parser only fills in
// octane95 + diesel — that's also why it's kept last under 'auto'.
// IPT's page is much heavier (a full corporate site, not a lean price
// page) so it gets a longer per-fetch timeout — the default 8s was
// sometimes too tight for a CORS relay to fetch and return it in time.
export const FUEL_SOURCES = [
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
export const FUEL_PROXIES = [
  { id: 'allorigins', label: 'AllOrigins', build: url => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url) },
  { id: 'corsproxy', label: 'CORSProxy.io', build: url => 'https://corsproxy.io/?url=' + encodeURIComponent(url) },
  { id: 'codetabs', label: 'CodeTabs', build: url => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(url) },
  { id: 'thingproxy', label: 'ThingProxy', build: url => 'https://thingproxy.freeboard.io/fetch/' + url },
  { id: 'jina', label: 'Jina Reader (renders JS)', build: url => 'https://r.jina.ai/' + url }
];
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
