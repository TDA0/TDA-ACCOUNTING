// The lists and highlights of the month on the Overview page.
import { relUSD } from '../../domain/entry-amounts.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtLBP, fmtUSD, isoLocal } from '../../utils/format.js';

function currentStreakDays(){
  const datesWithEntries = new Set(state.entries.map(e=>e.date));
  let streak = 0;
  const d = new Date();
  // Nothing entered yet today doesn't break a streak that was alive yesterday.
  if(!datesWithEntries.has(isoLocal(d))) d.setDate(d.getDate()-1);
  while(true){
    const iso = isoLocal(d);
    if(datesWithEntries.has(iso)){ streak++; d.setDate(d.getDate()-1); } else break;
  }
  return streak;
}

// The ten largest categories, each with a bar relative to the largest.
export function renderTopCategories(id, byCat, emptyText, fillAttr = ''){
  const cats = Object.keys(byCat);
  if(cats.length === 0){
    $(id).innerHTML = `<div class="empty">${emptyText}</div>`;
    return;
  }
  const ranked = cats.map(c => ({c, usd:byCat[c].USD, lbp:byCat[c].LBP, relUSD:byCat[c].relUSD}))
    .sort((a,b)=> b.relUSD - a.relUSD)
    .slice(0, 10);
  const max = Math.max(1, ...ranked.map(r=> r.relUSD));
  $(id).innerHTML = ranked.map(r=>{
    const pct = Math.round((r.relUSD / max) * 100);
    return `
        <div class="cat-bar-row">
          <div class="cbl"><span data-saved>${escapeHtml(r.c)}</span><span class="cbl-amount">${r.usd?fmtUSD(r.usd):''} ${r.lbp?fmtLBP(r.lbp):''}</span></div>
          <div class="track"><div class="fill" style="width:${pct}%;"${fillAttr}></div></div>
        </div>
      `;
  }).join('');
}

export function renderNotableDays(thisMonthList){
  const dayTotals = {};
  thisMonthList.forEach(e=>{
    dayTotals[e.date] = dayTotals[e.date] || {exp:0, inc:0};
    const rel = relUSD(e);
    if(e.type==='expense') dayTotals[e.date].exp += rel;
    else if(e.type==='income' || e.type==='salary') dayTotals[e.date].inc += rel;
  });
  const dayKeys = Object.keys(dayTotals);
  let worstDay = null, bestIncDay = null;
  dayKeys.forEach(k=>{
    if(!worstDay || dayTotals[k].exp > dayTotals[worstDay].exp) worstDay = k;
    if(!bestIncDay || dayTotals[k].inc > dayTotals[bestIncDay].inc) bestIncDay = k;
  });
  const fmtDay = (iso) => iso ? new Date(iso+'T00:00:00').toLocaleDateString('en-US',{month:'short', day:'numeric'}) : '—';
  $('ov-notable-days').innerHTML = `
    <div class="stat-box expense"><div class="lbl">Highest spending day</div><div class="val">${worstDay && dayTotals[worstDay].exp > 0 ? fmtDay(worstDay) + '<br><span class="val-note">≈ '+fmtUSD(dayTotals[worstDay].exp)+'</span>' : '—'}</div></div>
    <div class="stat-box income"><div class="lbl">Highest income day</div><div class="val">${bestIncDay && dayTotals[bestIncDay].inc > 0 ? fmtDay(bestIncDay) + '<br><span class="val-note">≈ '+fmtUSD(dayTotals[bestIncDay].inc)+'</span>' : '—'}</div></div>
  `;
}

export function renderMomentum(s, thisMonthList, daysInMonth){
  const streak = currentStreakDays();
  const spendingDays = new Set(thisMonthList.filter(e=>e.type==='expense').map(e=>e.date)).size;
  const bigExpHtml = s.biggestExpense
    ? `${s.biggestExpense.currency === 'USD' ? fmtUSD(s.biggestExpense.amount) : fmtLBP(s.biggestExpense.amount)}<br><span class="val-note" data-saved>${escapeHtml(s.biggestExpense.category)}</span>`
    : '—';
  const bigIncHtml = s.biggestIncome
    ? `${s.biggestIncome.currency === 'USD' ? fmtUSD(s.biggestIncome.amount) : fmtLBP(s.biggestIncome.amount)}<br><span class="val-note" data-saved>${escapeHtml(s.biggestIncome.category)}</span>`
    : '—';
  $('ov-momentum').innerHTML = `
    <div class="stat-box"><div class="lbl">Logging streak</div><div class="val">${streak} day${streak===1?'':'s'}</div></div>
    <div class="stat-box"><div class="lbl">Days with spending</div><div class="val">${spendingDays} / ${daysInMonth}</div></div>
    <div class="stat-box expense"><div class="lbl">Biggest expense</div><div class="val">${bigExpHtml}</div></div>
    <div class="stat-box income"><div class="lbl">Biggest income</div><div class="val">${bigIncHtml}</div></div>
  `;
}

export function renderRecentEntries(){
  const recent = state.entries.slice().sort((a,b)=> b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0,6);
  if(recent.length === 0){
    $('ov-recent').innerHTML = '<div class="empty">Nothing logged yet.</div>';
  } else {
    $('ov-recent').innerHTML = recent.map(e=>`
      <div class="ledger-row">
        <div class="lr-top">
          <div class="lr-cat"><div class="t" data-saved>${escapeHtml(e.category)}</div></div>
          <div class="lr-amt ${escapeHtml(e.type)}">${e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount)}</div>
        </div>
        <div class="lr-sub">
          <span class="lr-tag ${escapeHtml(e.type)}">${escapeHtml(e.type)}</span>
          <div class="lr-date">${escapeHtml(e.date)}</div>
        </div>
      </div>
    `).join('');
  }
}
