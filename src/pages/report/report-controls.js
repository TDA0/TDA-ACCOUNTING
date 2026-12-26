// The controls that choose what the report covers.
import { MONTH_NAMES } from '../../state.js';
import { $ } from '../../utils/format.js';

export let reportType = 'financial'; // 'financial' | 'activity' | 'combined'
export const monthGrid = $('rep-month-grid');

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
  $('rep-orientation').addEventListener('change', ()=>{
    const landscape = $('rep-orientation').value === 'landscape';
    $('print-orientation-style').textContent = landscape
      ? '@page{ size:A4 landscape; margin:14mm 14mm 18mm; }'
      : '@page{ size:A4 portrait; margin:14mm 14mm 18mm; }';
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
    chip.addEventListener('click', (ev)=>{
      ev.preventDefault();
      const cb = chip.querySelector('input');
      cb.checked = !cb.checked;
      chip.classList.toggle('on', cb.checked);
    });
    monthGrid.appendChild(chip);
  });

  // Live "Report to generate" summary + pressed-state for the type toggle and quick chips.
  (function(){
    const TYPE_LABEL = {financial:'Financial', activity:'Calendar & Activity', combined:'Combined'};
    function update(){
      const box = $('rep-summary'), txt = $('rep-summary-text');
      if(!box || !txt) return;
      const scope = $('rep-scope').value;
      let period, warn = false;
      if(scope === 'month'){
        const v = $('rep-month').value;
        if(v){ const [y,m] = v.split('-').map(Number); period = MONTH_NAMES[m-1] + ' ' + y; }
        else { period = 'Pick a month'; warn = true; }
      } else if(scope === 'year'){
        const y = parseInt($('rep-year').value, 10);
        if(y){ period = 'Full year ' + y; } else { period = 'Enter a year'; warn = true; }
      } else if(scope === 'multi'){
        const y = parseInt($('rep-multi-year').value, 10);
        const n = document.querySelectorAll('#rep-month-grid input:checked').length;
        if(!y){ period = 'Enter a year'; warn = true; }
        else if(!n){ period = 'Select at least one month of ' + y; warn = true; }
        else period = n + (n === 1 ? ' month' : ' months') + ' of ' + y;
      } else { period = 'All time'; }
      const orient = $('rep-orientation').value === 'landscape' ? 'A4 Landscape' : 'A4 Portrait';
      txt.textContent = (TYPE_LABEL[reportType] || 'Financial') + ' report · ' + period + ' · ' + orient;
      box.classList.toggle('warn', warn);
      document.querySelectorAll('#rep-type-toggle button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false'));
      document.querySelectorAll('#rep-quick .rep-chip').forEach(c => c.setAttribute('aria-pressed', c.classList.contains('on') ? 'true' : 'false'));
    }
    ['rep-scope','rep-month','rep-year','rep-multi-year','rep-orientation'].forEach(id => {
      $(id).addEventListener('input', update); $(id).addEventListener('change', update);
    });
    document.querySelectorAll('#rep-type-toggle button, #rep-quick .rep-chip').forEach(b => b.addEventListener('click', () => setTimeout(update, 0)));
    $('rep-month-grid').addEventListener('click', () => setTimeout(update, 0));
    update();
    // init() fills in today's month/year after load — refresh once more then.
    setTimeout(update, 400);
    window.addEventListener('focus', update);
  })();
}
