import { $, fmtLBP, fmtUSD } from '../utils/format.js';
import { relUSD } from '../pages/overview/gold-fuel-calculator.js';
import { escapeHtml } from '../utils/amount-input.js';

// ---------- donut / circle charts ----------
const DONUT_COLORS = ['#1E3D32','#A9803F','#2F6478','#9C4438','#3E6B4F','#C9A96A','#7a7358','#28503F','#5B8FA8','#B5651D','#6b4d8f','#c9636a'];

export function donutChartHtml(byCat, opts={}){
  const curr = opts.curr || 'USD';
  const fmt = curr === 'USD' ? fmtUSD : fmtLBP;
  const valKey = curr === 'USD' ? 'relUSD' : 'relLBP';
  const cats = Object.keys(byCat);
  const ranked = cats.map(c => ({c, val: byCat[c][valKey] !== undefined ? byCat[c][valKey] : byCat[c].relUSD}))
    .filter(r => r.val > 0)
    .sort((a,b) => b.val - a.val);
  const total = ranked.reduce((sum,r) => sum + r.val, 0);
  if(!ranked.length || total <= 0) return `<div class="empty">${opts.emptyText || 'No data for this period yet.'}</div>`;
  const MAX_SLICES = 9;
  let sliceData = ranked;
  if(ranked.length > MAX_SLICES){
    const head = ranked.slice(0, MAX_SLICES-1);
    const restVal = ranked.slice(MAX_SLICES-1).reduce((s,r)=>s+r.val,0);
    sliceData = [...head, {c:'Other', val:restVal}];
  }
  let acc = 0;
  const stops = sliceData.map((r,i)=>{
    const start = (acc/total)*360;
    acc += r.val;
    const end = (acc/total)*360;
    return `${DONUT_COLORS[i % DONUT_COLORS.length]} ${start.toFixed(2)}deg ${end.toFixed(2)}deg`;
  }).join(', ');
  const legend = sliceData.map((r,i)=>{
    const pct = Math.round((r.val/total)*100);
    return `<div class="donut-legend-row"><span class="sw" style="background:${DONUT_COLORS[i % DONUT_COLORS.length]};"></span><span class="dl-cat">${escapeHtml(r.c)}</span><span class="dl-pct">${pct}%</span></div>`;
  }).join('');
  return `
    <div class="donut-wrap">
      <div class="donut" style="background:conic-gradient(${stops});">
        <div class="donut-hole"><div class="dh-total">${fmt(total)}</div><div class="dh-lbl">${opts.centerLabel || 'total'}</div></div>
      </div>
      <div class="donut-legend">${legend}</div>
    </div>
  `;
}

export function renderWeekdayBreakdown(list){
  const wrap = $('stats-weekday');
  if(!wrap) return;
  const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const totals = [0,0,0,0,0,0,0];
  let any = false;
  list.filter(e=>e.type==='expense').forEach(e=>{
    const dow = new Date(e.date+'T00:00:00').getDay();
    totals[dow] += relUSD(e);
    any = true;
  });
  if(!any){
    wrap.innerHTML = '<div class="empty">No expenses in this period yet.</div>';
    return;
  }
  const max = Math.max(1, ...totals);
  wrap.innerHTML = `
    <div class="bars" style="height:110px;">
      ${dayNames.map((d,i)=>{
        const h = Math.max(1, (totals[i]/max)*100);
        return `
          <div class="bar-col">
            <div class="bar-pair"><div class="bar exp" style="height:${h}%;" title="${d}: ${fmtUSD(totals[i])}"></div></div>
            <div class="bl">${d}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
