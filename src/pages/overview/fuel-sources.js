// Public pages with Lebanese fuel prices, the service that fetches them, and how each page is read.
import { isoLocal } from '../../utils/format.js';

// Under 'auto' they are tried in this order; the id pins a single one.
// IPT comes first: it is the distributor itself and shows a new price list
// days before the others. Its page is heavy, so it gets more time.
// globalpetrolprices.com lists one gasoline grade and prices LPG per liter,
// so only gasoline and diesel are read from it, and it comes last.
export const FUEL_SOURCES = [
  { id: 'ipt', url: 'https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices', parse: parseFuelPricesHtmlIPT, label: 'IPT', timeoutMs: 25000, direct: true },
  { id: 'tfp', url: 'https://www.thefuelprice.com/Flb/en', parse: parseFuelPricesHtmlTFP, label: 'thefuelprice.com' },
  { id: 'gpp', url: 'https://www.globalpetrolprices.com/Lebanon/', parse: parseFuelPricesHtmlGPP, label: 'globalpetrolprices.com' }
];
// Browsers may read IPT's page directly (direct: true), which is tried first.
// They may not read the others, so Jina Reader, a free service, fetches those,
// and IPT's when it doesn't answer. It would fetch any address, so the page may only ask it for
// the ones above (see vite.config.js).
export const relayed = (url) => 'https://r.jina.ai/' + url;
// Scans every table row in the fetched page for a recognizable label
// ("Gasoline 95", "Diesel", "L.P.G", ...) and takes the price from the cell
// after it, rather than depending on specific CSS classes or column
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
      // The label holds numbers too ("Gasoline 95"), so the price is read from its own cell.
      const price = row.querySelectorAll('td,th')[1]?.textContent || '';
      const lower = text.toLowerCase();
      // Lebanon quotes gasoline/diesel per 20L gallon on this source —
      // divide down to a per-liter figure, which is the unit this app
      // stores and displays everywhere else. LPG is priced per cylinder
      // already, matching this app's per-bottle unit, so no conversion.
      const perLiter = /gallon/.test(lower) ? 20 : 1;
      if(/gasoline\s*95|octane\s*95|95\s*octane/.test(lower) && result.octane95 == null){
        const n = numFromText(price); if(n) result.octane95 = n / perLiter;
      } else if(/gasoline\s*98|octane\s*98|98\s*octane/.test(lower) && result.octane98 == null){
        const n = numFromText(price); if(n) result.octane98 = n / perLiter;
      } else if(/diesel/.test(lower) && result.diesel == null){
        const n = numFromText(price); if(n) result.diesel = n / perLiter;
      } else if(/l\.?p\.?g|cooking gas/.test(lower) && result.gas == null){
        const n = numFromText(price); if(n) result.gas = n;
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
      if(m) asOfIso = m[3] + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0'); // day first
    }
    if(result.octane95 == null && result.diesel == null) return null;
    return { octane95: result.octane95 || null, octane98: null, diesel: result.diesel || null, gas: null, asOfIso };
  }catch(e){ return null; }
}
// IPT publishes a short "UNL 95 / UNL 98 / Diesel / Gas (LPG)" list under a
// "Weekly Fuel Prices 29/12/2026" heading (day first). It is read from the
// page's text, so a change of layout doesn't matter. Gasoline and diesel are
// per 20 liters there and LPG per 10 kg cylinder, this app's unit.
function parseFuelPricesHtmlIPT(html){
  try{
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style').forEach(el => el.remove());
    const text = doc.body.textContent.replace(/\s+/g, ' ');
    // The first full amount (2,124,000) after the label and before the next
    // one, so that menu links and a "(20L)" beside the label are not read as prices.
    const priceAfter = (label)=>{
      const m = text.match(new RegExp(label + String.raw`(?:(?!UNL|Diesel|LPG).){0,60}?(\d{1,3}(?:[,.]\d{3})+|\d{6,})`, 'i'));
      return m ? Number(m[1].replace(/[,.]/g, '')) : null;
    };
    const perLiter = (label)=>{ const price = priceAfter(label); return price ? price / 20 : null; };
    const prices = {
      octane95: perLiter(String.raw`UNL\s*95`),
      octane98: perLiter(String.raw`UNL\s*98`),
      diesel: perLiter('Diesel'),
      gas: priceAfter(String.raw`Gas\s*\(\s*LPG\s*\)`),
    };
    if(!Object.values(prices).some(Boolean)) return null;
    const date = text.match(/Weekly Fuel Prices\D{0,20}(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})/i);
    return { ...prices, asOfIso: date ? `${date[3]}-${date[2].padStart(2,'0')}-${date[1].padStart(2,'0')}` : null };
  }catch(e){ return null; }
}
