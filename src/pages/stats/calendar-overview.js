import { setupTurning } from '../../components/swipe.js';
import { MONTH_NAMES } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';

// ---------- statistics: calendar overview ----------
const YEAR_GRID_SIZE = 12;
const calState = { scope:'day', year: new Date().getFullYear(), month: new Date().getMonth(), currency:'USD', yearRangeStart: new Date().getFullYear() - 5 };

function calNetForList(list, currency){
  const s = computeStats(list);
  return currency === 'USD' ? s.netUSD : s.netLBP;
}

function calFmt(n, currency){
  // Compact formatting so large totals still fit inside a small
  // calendar cell (e.g. 1,500,000 LBP -> 1.5M LBP).
  const abs = Math.abs(n);
  for(const [size, unit] of [[1e9,'B'],[1e6,'M'],[1e3,'K']]){
    // What would be written as 1000 of a unit is 1 of the next.
    if(abs < (unit === 'K' ? size : size*0.9995)) continue;
    const digits = abs >= size*100 ? 0 : (abs >= size*10 || unit === 'K') ? 1 : 2;
    return (n/size).toFixed(digits).replace(/\.0+$/,'') + unit;
  }
  return currency === 'USD' ? fmtUSD(n) : fmtLBP(n);
}

function renderCalendarDayGrid(){
  const y = calState.year, m = calState.month, cur = calState.currency;
  const first = new Date(y, m, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday first, like the activity calendar
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const todayStr = todayISO();

  const weekdayLabels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  let cellsHtml = weekdayLabels.map(w=>`<div class="cal-weekday">${w}</div>`).join('');
  for(let i=0;i<startOffset;i++) cellsHtml += `<div class="cal-cell empty"></div>`;

  let monthTotal = 0;
  for(let day=1; day<=daysInMonth; day++){
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const list = filterEntries({day:dateStr});
    const net = calNetForList(list, cur);
    monthTotal += net;
    const hasData = list.length > 0;
    const isToday = dateStr === todayStr;
    const valClass = net > 0 ? 'pos' : (net < 0 ? 'neg' : '');
    cellsHtml += `
      <div class="cal-cell${hasData ? ' has-data' : ''}${isToday ? ' today' : ''}" data-date="${dateStr}"${hasData ? ' role="button" tabindex="0"' : ''} data-net="${Number(net)||0}" data-count="${list.length}">
        <span class="cn">${day}</span>
        ${hasData ? `<span class="cv ${valClass || 'zero'}">${calFmt(net, cur).replace(' LBP', '').replace(/\.\d\d$/, '<span class="cents">$&</span>')}</span>` : ''}
      </div>
    `;
  }
  for(let i=startOffset+daysInMonth; i%7; i++) cellsHtml += `<div class="cal-cell empty"></div>`;
  $('cal-grid-wrap').innerHTML = `<div class="cal-grid">${cellsHtml}</div>`;
  $('cal-title').textContent = MONTH_NAMES[m] + ' ' + y;
  $('cal-grid-wrap').querySelectorAll('.cal-cell.has-data').forEach(cell=>{
    cell.addEventListener('click', ()=>{
      $('cal-grid-wrap').querySelectorAll('.cal-cell.selected').forEach(c=>c.classList.remove('selected'));
      cell.classList.add('selected');
      const d = new Date(cell.dataset.date + 'T00:00:00');
      const label = d.toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric', year:'numeric'});
      const net = parseFloat(cell.dataset.net);
      const count = cell.dataset.count;
      const amtClass = net > 0 ? 'pos' : (net < 0 ? 'neg' : '');
      const detail = $('cal-day-detail');
      detail.classList.add('filled');
      detail.innerHTML = `
        <div>
          <div class="cdd-date">${label}</div>
          <div class="cdd-meta">${count} ${count == 1 ? 'entry' : 'entries'}</div>
        </div>
        <span class="cdd-amt ${amtClass}">${cur === 'USD' ? fmtUSD(net) : fmtLBP(net)}</span>
      `;
    });
  });
  return monthTotal;
}

function renderCalendarMonthGrid(){
  const y = calState.year, cur = calState.currency;
  const now = new Date();
  let cellsHtml = '';
  let yearTotal = 0;
  for(let m=0;m<12;m++){
    const list = filterEntries({year:y, month:m});
    const net = calNetForList(list, cur);
    yearTotal += net;
    const hasData = list.length > 0;
    const isCurrent = (y === now.getFullYear() && m === now.getMonth());
    const valClass = net > 0 ? 'pos' : (net < 0 ? 'neg' : 'zero');
    cellsHtml += `
      <div class="cal-month-cell${hasData ? ' has-data' : ''}${isCurrent ? ' current' : ''}" data-month="${m}"${hasData ? ' role="button" tabindex="0"' : ''} data-net="${Number(net)||0}" data-count="${list.length}">
        <span class="cmn">${MONTH_NAMES[m].slice(0,3)}</span>
        <span class="cmv ${valClass}">${hasData ? calFmt(net, cur) : '—'}</span>
      </div>
    `;
  }
  $('cal-grid-wrap').innerHTML = `<div class="cal-month-grid">${cellsHtml}</div>`;
  $('cal-title').textContent = 'Year ' + y;
  $('cal-grid-wrap').querySelectorAll('.cal-month-cell.has-data').forEach(cell=>{
    cell.addEventListener('click', ()=>{
      $('cal-grid-wrap').querySelectorAll('.cal-month-cell.selected').forEach(c=>c.classList.remove('selected'));
      cell.classList.add('selected');
      const mi = parseInt(cell.dataset.month, 10);
      const net = parseFloat(cell.dataset.net);
      const count = cell.dataset.count;
      const amtClass = net > 0 ? 'pos' : (net < 0 ? 'neg' : '');
      const detail = $('cal-day-detail');
      detail.classList.add('filled');
      detail.innerHTML = `
        <div>
          <div class="cdd-date">${MONTH_NAMES[mi]} ${y}</div>
          <div class="cdd-meta">${count} ${count == 1 ? 'entry' : 'entries'}</div>
        </div>
        <span class="cdd-amt ${amtClass}">${cur === 'USD' ? fmtUSD(net) : fmtLBP(net)}</span>
      `;
    });
  });
  return yearTotal;
}

function renderCalendarYearGrid(){
  const cur = calState.currency;
  const now = new Date();
  const startY = calState.yearRangeStart;
  let cellsHtml = '';
  let rangeTotal = 0;
  for(let i=0;i<YEAR_GRID_SIZE;i++){
    const y = startY + i;
    const list = filterEntries({year:y});
    const net = calNetForList(list, cur);
    rangeTotal += net;
    const hasData = list.length > 0;
    const isCurrent = y === now.getFullYear();
    const valClass = net > 0 ? 'pos' : (net < 0 ? 'neg' : 'zero');
    cellsHtml += `
      <div class="cal-month-cell${hasData ? ' has-data' : ''}${isCurrent ? ' current' : ''}" data-year="${y}"${hasData ? ' role="button" tabindex="0"' : ''} data-net="${Number(net)||0}" data-count="${list.length}">
        <span class="cmn">${y}</span>
        <span class="cmv ${valClass}">${hasData ? calFmt(net, cur) : '—'}</span>
      </div>
    `;
  }
  $('cal-grid-wrap').innerHTML = `<div class="cal-month-grid">${cellsHtml}</div>`;
  $('cal-title').textContent = startY + '–' + (startY + YEAR_GRID_SIZE - 1);
  $('cal-grid-wrap').querySelectorAll('.cal-month-cell.has-data').forEach(cell=>{
    cell.addEventListener('click', ()=>{
      $('cal-grid-wrap').querySelectorAll('.cal-month-cell.selected').forEach(c=>c.classList.remove('selected'));
      cell.classList.add('selected');
      const y = parseInt(cell.dataset.year, 10);
      const net = parseFloat(cell.dataset.net);
      const count = cell.dataset.count;
      const amtClass = net > 0 ? 'pos' : (net < 0 ? 'neg' : '');
      const detail = $('cal-day-detail');
      detail.classList.add('filled');
      detail.innerHTML = `
        <div>
          <div class="cdd-date">Year ${y}</div>
          <div class="cdd-meta">${count} ${count == 1 ? 'entry' : 'entries'}</div>
        </div>
        <span class="cdd-amt ${amtClass}">${cur === 'USD' ? fmtUSD(net) : fmtLBP(net)}</span>
      `;
    });
  });
  return rangeTotal;
}

export function renderCalendar(){
  const detail = $('cal-day-detail');
  detail.classList.remove('filled');
  const hint = calState.scope === 'day' ? 'Tap any day to see its full total'
    : calState.scope === 'month' ? 'Tap any month to see its full total'
    : 'Tap any year to see its full total';
  detail.innerHTML = `<span class="cdd-label">${hint}</span>`;
  const total = calState.scope === 'day' ? renderCalendarDayGrid()
    : calState.scope === 'month' ? renderCalendarMonthGrid()
    : renderCalendarYearGrid();
  const totalEl = $('cal-total-val');
  totalEl.textContent = total === 0 ? (calState.currency === 'USD' ? fmtUSD(0) : fmtLBP(0)) : (calState.currency === 'USD' ? fmtUSD(total) : fmtLBP(total));
  totalEl.classList.toggle('pos', total > 0);
  totalEl.classList.toggle('neg', total < 0);
}

export function setupCalendarOverview() {
  setupTurning($('cal-grid-wrap'), $('cal-prev'), $('cal-next'));
  $('cal-prev').addEventListener('click', ()=>{
    if(calState.scope === 'day'){
      calState.month -= 1;
      if(calState.month < 0){ calState.month = 11; calState.year -= 1; }
    } else if(calState.scope === 'month'){
      calState.year -= 1;
    } else {
      calState.yearRangeStart -= YEAR_GRID_SIZE;
    }
    renderCalendar();
  });
  $('cal-next').addEventListener('click', ()=>{
    if(calState.scope === 'day'){
      calState.month += 1;
      if(calState.month > 11){ calState.month = 0; calState.year += 1; }
    } else if(calState.scope === 'month'){
      calState.year += 1;
    } else {
      calState.yearRangeStart += YEAR_GRID_SIZE;
    }
    renderCalendar();
  });
  document.querySelectorAll('#cal-scope-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      calState.scope = btn.dataset.calscope;
      document.querySelectorAll('#cal-scope-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      renderCalendar();
    });
  });
  document.querySelectorAll('#cal-curr-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      calState.currency = btn.dataset.c;
      document.querySelectorAll('#cal-curr-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      renderCalendar();
    });
  });
}
