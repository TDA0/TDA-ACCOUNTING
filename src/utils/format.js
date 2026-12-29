
export const $ = (id) => document.getElementById(id);
/* Changes a button's words and keeps its icon. */
export function setButtonText(button, text){
  const svg = button.querySelector('svg');
  button.replaceChildren(...(svg ? [svg] : []), text);
}
// Local calendar date (YYYY-MM-DD). toISOString() is UTC, which returns the
// wrong day for anyone east/west of UTC around midnight (e.g. Lebanon, UTC+2/+3),
// so every "today"/local-date calculation goes through these instead.
export const isoLocal = (d) => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
export const todayISO = () => isoLocal(new Date());
// Made once, like twoDecimals below: a list asks for dozens of names on every key press of a search.
const shortDate = (parts) => new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', ...parts});
const withWeekday = shortDate({weekday:'short'}), withYear = shortDate({year:'numeric'});
/* A date as people say it: "Today", "Yesterday", "Wed, Dec 23". Days of another year say
   which one, unless underMonth: the list then has the month and year above it. */
export function dayName(iso, now, {underMonth = false} = {}){
  const day = new Date(iso + 'T00:00:00');
  if(iso === isoLocal(now)) return 'Today';
  if(iso === isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  if(Number.isNaN(day.getTime())) return String(iso);
  return (underMonth || day.getFullYear() === now.getFullYear() ? withWeekday : withYear).format(day);
}
// Fallback LBP-per-USD rate, used ONLY for entries saved before per-entry
// exchange rates existed (see entryRate() in domain/exchange-rate.js). It never affects any
// entry that carries its own .rate, and it is never written back onto
// old entries — it just lets legacy data keep rendering as it always has.
export const LBP_PER_USD = 90000;
// Made once: toLocaleString makes a new one on every call, which takes a phone
// half a second for a few thousand amounts.
const twoDecimals = new Intl.NumberFormat('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
export const fmtUSD = (n) => {
  // Sign goes before the currency symbol ("-$150.00", not "$-150.00"), and a
  // value that rounds to zero never shows as "-$0.00".
  const v = Number(n) || 0;
  const neg = v <= -0.005;
  return (neg ? '-' : '') + '$' + twoDecimals.format(Math.abs(v));
};
export const fmtLBP = (n) => {
  const v = Number(n) || 0;
  return twoDecimals.format(Math.abs(v) < 0.005 ? 0 : v) + ' LBP';
};

/* A part of a whole as HTML, 0 to 100. A small part is never shown as nothing. */
export const percentHtml = (share) => (share > 0 && share < 0.5 ? '&lt;1%' : `${Math.round(share)}%`);

// The order in which amounts stand wherever both currencies are shown.
export const CURRENCIES = ['USD', 'LBP'];
export function fmtByCurrency(n, currency){ return currency === 'LBP' ? fmtLBP(n) : fmtUSD(n); }

/* Large amounts in few signs, for the cells of a calendar: 1,500,000 LBP is "1.5M LBP".
   Amounts in USD below `wholeBelow` are written in full. */
export function shortAmount(n, currency, wholeBelow = 0){
  const usd = currency !== 'LBP';
  if(usd && n < wholeBelow) return fmtUSD(n);
  for(const [size, unit] of [[1e9,'B'],[1e6,'M'],[1e3,'K']]){
    // What would be written as 1000 of a unit is 1 of the next.
    if(n < (unit === 'K' ? size : size*0.9995)) continue;
    const digits = usd ? (n >= size*9.95 ? 0 : 1) : n >= size*100 ? 0 : (n >= size*10 || unit === 'K') ? 1 : 2;
    return (usd ? '$' : '') + (n/size).toFixed(digits).replace(/\.0+$/,'') + unit + (usd ? '' : ' LBP');
  }
  return fmtByCurrency(n, currency);
}
