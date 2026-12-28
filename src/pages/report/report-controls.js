// The controls that choose what the report covers.
import { play } from '../../components/motion.js';
import { translate } from '../../i18n/index.js';
import { MONTH_NAMES } from '../../state.js';
import { $ } from '../../utils/format.js';

export let reportType = 'financial'; // 'financial' | 'activity' | 'combined'
export const monthGrid = $('rep-month-grid');

// What the paper looks like when the page itself is printed. The style stands last
// in the page, so it wins over the plain A4 page in styles/report/on-paper.css.
export function setPrintPage(){
  const size = $('rep-orientation').value === 'landscape' ? 'landscape' : 'portrait';
  const [before, between, after] = translate('Page 1 of 2').replace(/[\u2066-\u2069]/g, '').split(/[12]/);
  const quoted = (text) => JSON.stringify(text);
  const style = $('print-orientation-style');
  document.head.append(style);
  style.textContent = `@page{ size:A4 ${size}; margin:14mm 14mm 18mm;
    @bottom-center{ content:${quoted(before)} counter(page) ${quoted(between)} counter(pages) ${quoted(after)}; } }`;
}

// ---------- the settings a report was made with ----------
let shownFor = null; // null while no report is on the page
const settingsNow = () => {
  const scope = $('rep-scope').value;
  const period = { month: $('rep-month').value, year: $('rep-year').value, all: '',
    multi: [$('rep-multi-year').value, ...[...monthGrid.querySelectorAll('input:checked')].map(box => box.value)].join() }[scope];
  return [reportType, scope, period].join('|');
};
/* Remembers what the report on the page covers, so later changes can say it is out of date. */
export function reportShown(yes){
  if(yes) setPrintPage();
  shownFor = yes ? settingsNow() : null;
  $('rep-stale').hidden = true;
}

export function setupReportControls() {
  document.querySelectorAll('#rep-type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      reportType = btn.dataset.reptype;
      document.querySelectorAll('#rep-type-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      // Calendar/Activity content is generated per-month (or per-year); a
      // multi-month or all-time financial-style scope doesn't map onto a
      // single printable calendar, so those two options are hidden for it.
      const multiOpt = $('rep-scope').querySelector('option[value="multi"]');
      const allOpt = $('rep-scope').querySelector('option[value="all"]');
      const hideThem = reportType !== 'financial';
      multiOpt.disabled = hideThem;
      allOpt.disabled = hideThem;
      if(hideThem && (['multi','all'].includes($('rep-scope').value))){
        $('rep-scope').value = 'month';
        $('rep-scope').dispatchEvent(new Event('change'));
      }
    });
  });
  $('rep-scope').addEventListener('change', ()=>{
    const v = $('rep-scope').value;
    $('rep-month-wrap').style.display = v === 'month' ? '' : 'none';
    $('rep-year-wrap').style.display = v === 'year' ? '' : 'none';
    $('rep-multi-wrap').style.display = v === 'multi' ? '' : 'none';
  });

  // Quick period chips: set scope/month/year in one tap, then reuse the normal change handlers.
  (function(){
    const chips = Array.from(document.querySelectorAll('#rep-quick .rep-chip'));
    const setScope = v => { $('rep-scope').value = v; $('rep-scope').dispatchEvent(new Event('change')); };
    const pad = n => String(n).padStart(2, '0');
    function syncChips(){
      const allOpt = $('rep-scope').querySelector('option[value="all"]');
      chips.forEach(c => { if(c.dataset.quick === 'all') c.disabled = !!(allOpt && allOpt.disabled); });
    }
    chips.forEach(c => c.addEventListener('click', () => {
      if(c.disabled) return;
      const now = new Date(), q = c.dataset.quick;
      if(q === 'this-month'){ setScope('month'); $('rep-month').value = now.getFullYear() + '-' + pad(now.getMonth() + 1); }
      else if(q === 'last-month'){ const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); setScope('month'); $('rep-month').value = d.getFullYear() + '-' + pad(d.getMonth() + 1); }
      else if(q === 'this-year'){ setScope('year'); $('rep-year').value = now.getFullYear(); }
      else if(q === 'all'){ setScope('all'); }
      chips.forEach(x => x.classList.toggle('on', x === c));
    }));
    // Changing the controls by hand clears the highlighted chip; type toggle can disable "All time".
    ['rep-scope','rep-month','rep-year'].forEach(id => $(id).addEventListener('input', () => chips.forEach(x => x.classList.remove('on'))));
    document.querySelectorAll('#rep-type-toggle button').forEach(b => b.addEventListener('click', () => { syncChips(); if(b.dataset.reptype !== 'financial') chips.forEach(x => { if(x.dataset.quick === 'all') x.classList.remove('on'); }); }));
    syncChips();
  })();
  MONTH_NAMES.forEach((name, i)=>{
    const chip = document.createElement('label');
    chip.className = 'month-chip';
    chip.innerHTML = `<input type="checkbox" value="${i}"><span>${name.slice(0,3)}</span>`;
    chip.addEventListener('change', (ev)=> chip.classList.toggle('on', ev.target.checked));
    monthGrid.appendChild(chip);
  });

  $('rep-orientation').addEventListener('change', setPrintPage);
  $('rep-type-toggle').addEventListener('click', showReportSettings);
  $('rep-quick').addEventListener('click', showReportSettings);
  $('panel-report').addEventListener('input', showReportSettings);
  $('panel-report').addEventListener('change', showReportSettings);
  showReportSettings();
}

/* The line that says what will be made, and the pressed state of the buttons above it. */
const TYPE_LABEL = {financial:'Financial', activity:'Calendar & Activity', combined:'Combined'};
export function showReportSettings(){
  const scope = $('rep-scope').value;
  let period;
  if(scope === 'month'){
    const [y, m] = $('rep-month').value.split('-').map(Number);
    period = m ? MONTH_NAMES[m-1] + ' ' + y : 'Pick a month';
  } else if(scope === 'year'){
    const y = parseInt($('rep-year').value, 10);
    period = y ? 'Full year ' + y : 'Enter a year';
  } else if(scope === 'multi'){
    const y = parseInt($('rep-multi-year').value, 10);
    const n = monthGrid.querySelectorAll('input:checked').length;
    if(!y) period = 'Enter a year';
    else if(!n) period = 'Select at least one month of ' + y;
    else period = n + (n === 1 ? ' month' : ' months') + ' of ' + y;
  } else period = 'All time';
  const orient = $('rep-orientation').value === 'landscape' ? 'A4 Landscape' : 'A4 Portrait';
  const words = TYPE_LABEL[reportType] + ' report · ' + period + ' · ' + orient, text = $('rep-summary-text');
  if(text.dataset.words !== words){
    text.dataset.words = words;
    text.textContent = words;
    if(text.getClientRects().length) play(text, [{ opacity: 0, translate: '0 6px' }, {}], { duration: 260 });
  }
  $('rep-stale').hidden = shownFor === null || shownFor === settingsNow();
  document.querySelectorAll('#rep-type-toggle button, #rep-quick .rep-chip').forEach(b => b.setAttribute('aria-pressed', String(b.classList.contains('on'))));
}
