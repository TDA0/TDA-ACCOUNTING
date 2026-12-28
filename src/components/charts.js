import { $, CURRENCIES, fmtByCurrency } from '../utils/format.js';
import { escapeHtml } from '../utils/amount-input.js';
import { renderBarChart } from './bar-chart.js';

// ---------- donut / circle charts ----------
// Eight validated hues in a fixed order (see tokens.css), then a neutral grey for "Other".
const DONUT_COLORS = ['var(--cat-1)','var(--cat-2)','var(--cat-3)','var(--cat-4)','var(--cat-5)','var(--cat-6)','var(--cat-7)','var(--cat-8)','var(--cat-other)'];

const HUES = DONUT_COLORS.slice(0, -1);
// A category keeps its color in the USD and the LBP ring: the hues go by the order of the
// totals in both currencies. One past the last hue takes a hue this ring does not use.
function sliceColors(byCat, slices){
  const order = Object.keys(byCat).sort((a,b) => byCat[b].relUSD - byCat[a].relUSD);
  const colors = slices.map(r => r.rest ? undefined : HUES[order.indexOf(r.c)]);
  return colors.map((color, i) => {
    if(color || slices[i].rest) return color || DONUT_COLORS.at(-1);
    return colors[i] = HUES.find(hue => !colors.includes(hue)) || DONUT_COLORS.at(-1);
  });
}

export function donutChartHtml(byCat, opts={}){
  // With a currency: only what was entered in it. Without: everything, converted to USD.
  const fmt = (n) => fmtByCurrency(n, opts.curr || 'USD');
  const valKey = opts.curr || 'relUSD';
  const cats = Object.keys(byCat);
  const ranked = cats.map(c => ({c, val: byCat[c][valKey]}))
    .filter(r => r.val > 0)
    .sort((a,b) => b.val - a.val);
  const total = ranked.reduce((sum,r) => sum + r.val, 0);
  if(!ranked.length || total <= 0) return `<div class="empty">${opts.emptyText || 'No data for this period yet.'}</div>`;
  const MAX_SLICES = 9;
  let sliceData = ranked;
  if(ranked.length > MAX_SLICES){
    const head = ranked.slice(0, MAX_SLICES-1);
    const restVal = ranked.slice(MAX_SLICES-1).reduce((s,r)=>s+r.val,0);
    sliceData = [...head, {c:'Other', val:restVal, rest:true}];
  }
  const colors = sliceColors(byCat, sliceData);
  let acc = 0;
  const stops = sliceData.map((r,i)=>{
    const start = (acc/total)*360;
    acc += r.val;
    const end = (acc/total)*360;
    return `${colors[i]} ${start.toFixed(2)}deg ${end.toFixed(2)}deg`;
  }).join(', ');
  const legend = sliceData.map((r,i)=>{
    const pct = Math.round((r.val/total)*100);
    return `<div class="donut-legend-row"><span class="sw" style="background:${colors[i]};"></span><span class="dl-cat" data-saved>${escapeHtml(r.c)}</span><span class="dl-pct">${pct}%</span></div>`;
  }).join('');
  return `
    <div class="donut-wrap">
      <div class="donut" style="background:conic-gradient(${stops});">
        <div class="donut-hole"><div class="dh-total${fmt(total).length > 13 ? ' dh-total--long' : ''}">${fmt(total)}</div><div class="dh-lbl">${opts.centerLabel || 'total'}</div></div>
      </div>
      <div class="donut-legend">${legend}</div>
    </div>
  `;
}

const WEEKDAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function renderWeekdayBreakdown(list){
  const totals = Object.fromEntries(CURRENCIES.map(c => [c, [0,0,0,0,0,0,0]]));
  list.filter(e=>e.type==='expense').forEach(e=>{
    totals[e.currency === 'USD' ? 'USD' : 'LBP'][new Date(e.date+'T00:00:00').getDay()] += e.amount;
  });
  CURRENCIES.forEach(currency => renderBarChart($('stats-weekday-' + currency.toLowerCase()), {
    groups: WEEKDAYS.map((name, i) => ({ name, label: name.slice(0, 3), values: [totals[currency][i]] })),
    series: [{ kind: 'exp', name: 'Expenses' }],
    currency,
    startAt: 'largest',
    empty: 'No expenses in this period yet.',
  }));
}
